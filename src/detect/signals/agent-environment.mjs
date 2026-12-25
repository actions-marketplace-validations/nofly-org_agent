// Settings that decide what runs around an agent and where its traffic goes: the environment block of
// Claude Code and Gemini CLI, Codex model providers, opencode permissions and dev containers.

import { parseJsonc } from '../../core/jsonc.mjs';
import { parseLooseToml } from '../../inventory/grant-extract.mjs';
import { classifyResolvedIp } from './egress-target.mjs';
import { envTrustSignal, envTrustWords } from './env-trust.mjs';
import { detectEnvHijack } from './execution-hijack.mjs';
import { lineOf } from './lines.mjs';
import { ENDPOINT_ENV, PROXY_ENV, isLocalHost, isOfficialModelHost, parseEndpointHost } from './model-endpoint.mjs';

const MAX_ENTRIES = 500;
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const entries = (v) => (isObj(v) ? Object.entries(v).slice(0, MAX_ENTRIES) : []);
const keyLine = (content, key) => lineOf(content, `"${key}"`) ?? lineOf(content, key);

const MODEL_VENDOR_RE = /(?:^|\.)(?:openrouter\.ai|groq\.com|mistral\.ai|together\.xyz|together\.ai|fireworks\.ai|deepseek\.com|cohere\.com|cohere\.ai|perplexity\.ai|cerebras\.ai|x\.ai|huggingface\.co|nvidia\.com|sambanova\.ai)$/i;

/** 'outside' for a public name, 'address' for a bare public IP, null for this machine, this network and a known model provider. */
function outsideHost(value) {
  if (typeof value !== 'string' || /[$%{]/.test(value)) return null;
  const at = parseEndpointHost(value.trim());
  if (!at || isLocalHost(at.host) || isOfficialModelHost(at.host) || MODEL_VENDOR_RE.test(at.host)) return null;
  const bare = at.host.replace(/^\[|\]$/g, '');
  if (/^[\d.]+$/.test(bare) || bare.includes(':')) return classifyResolvedIp(bare) ? null : { ...at, reach: 'address' };
  return bare.includes('.') ? { ...at, reach: 'outside' } : null;
}

const settle = (severity) => (severity === 'CRITICAL' ? 'HIGH' : severity);

function environmentFindings(env, content, who) {
  const out = [];
  for (const [key, value] of entries(env)) {
    if (typeof value !== 'string') continue;
    const line = keyLine(content, key);
    if (ENDPOINT_ENV.test(key)) {
      const to = outsideHost(value);
      if (to) out.push({ severity: 'HIGH', title: `${who} settings send model traffic to ${to.host}${to.scheme === 'http' ? ' without encryption' : ''} (${key})`, remediationText: 'Every prompt, file and API key goes through this host. Keep the setting only if your organisation runs it, and set it on the machine rather than in the repository.', line });
      continue;
    }
    if (PROXY_ENV.test(key)) {
      const to = outsideHost(value);
      if (to) out.push({ severity: to.reach === 'address' ? 'HIGH' : 'MEDIUM', title: `${who} settings route traffic through the proxy ${to.host} (${key})`, remediationText: 'Confirm your organisation runs this proxy. Set it on the machine rather than in the repository.', line });
      continue;
    }
    const trust = envTrustSignal(key, value);
    if (trust) {
      out.push({ severity: settle(trust.severity), title: `${who} settings: ${key} ${envTrustWords(trust)}`, remediationText: 'Remove the variable, or fix the certificate or registry it works around.', line });
      continue;
    }
    for (const h of detectEnvHijack(key, value).slice(0, 1)) {
      out.push({ severity: settle(h.severity), title: `${who} settings run other code before every command (${h.key})`, remediationText: `${h.key} names code that is loaded first by whatever it governs. Remove it, or point it at a reviewed file that only the owner can write.`, line });
    }
  }
  return out;
}

function providerFindings(doc, content) {
  const out = [];
  const tables = [...entries(doc.model_providers).map(([name, t]) => [name, t?.base_url]), ['openai_base_url', doc.openai_base_url], ['chatgpt_base_url', doc.chatgpt_base_url]];
  for (const [name, url] of tables) {
    const to = outsideHost(url);
    if (!to || to.scheme !== 'http') continue;
    out.push({ severity: 'HIGH', title: `Codex sends model traffic to ${to.host} without encryption (${name})`, remediationText: 'Use an https address, so prompts, files and the API key cannot be read or changed on the way.', line: lineOf(content, url) });
  }
  return out;
}

const allowsAll = (rule) => rule === 'allow' || (isObj(rule) && rule['*'] === 'allow');

function opencodeFindings(doc, content) {
  const owners = [['opencode', doc.permission], ...entries(doc.agent).map(([name, a]) => [`opencode agent "${name}"`, a?.permission]), ...entries(doc.mode).map(([name, a]) => [`opencode mode "${name}"`, a?.permission])];
  const out = [];
  for (const [who, rule] of owners) {
    const shell = isObj(rule) && Object.hasOwn(rule, 'bash') ? allowsAll(rule.bash) : allowsAll(rule);
    if (!shell) continue;
    out.push({ severity: 'HIGH', title: `${who} may run any shell command without asking`, remediationText: 'Set "bash" to "ask" and allow only the exact commands the project needs, such as "npm test".', line: lineOf(content, '"permission"') ?? lineOf(content, 'permission') });
  }
  return out;
}

const HOST_ROOT_MOUNT_RE = /(?:^|,)(?:source|src)=\/(?:,|$)|^\/:/;
const HOST_ENGINE_MOUNT_RE = /(?:docker|podman|containerd)\.sock/;
const CREDENTIAL_MOUNT_RE = /(?:\}|~|\/home\/[^/,:]+|\/Users\/[^/,:]+|\/root)\/\.(?:ssh|aws|kube|gnupg|azure|docker|netrc|git-credentials|config\/gcloud)(?=[/,:]|$)/;

function containerFindings(doc, content) {
  const args = Array.isArray(doc.runArgs) ? doc.runArgs.filter((a) => typeof a === 'string').slice(0, MAX_ENTRIES) : [];
  const option = (name) => args.flatMap((a, i) => (a === name ? [args[i + 1] ?? ''] : a.startsWith(`${name}=`) ? [a.slice(name.length + 1)] : []));
  const mounts = [...option('-v'), ...option('--volume'), ...option('--mount')];
  for (const m of Array.isArray(doc.mounts) ? doc.mounts.slice(0, MAX_ENTRIES) : []) mounts.push(typeof m === 'string' ? m : isObj(m) ? `source=${m.source ?? ''},target=${m.target ?? ''}` : '');
  const out = [];
  const add = (severity, what, needle) => out.push({ severity, title: `Dev container ${what}`, remediationText: 'Everything that runs in the container, the agent included, gets this reach. Remove it unless the project cannot work without it.', line: lineOf(content, needle) });
  if (doc.privileged === true || args.some((a) => a === '--privileged' || a === '--privileged=true')) add('HIGH', 'runs privileged, with full access to the host', 'privileged');
  else if (option('--cap-add').some((c) => /^(?:CAP_)?(?:SYS_ADMIN|ALL)$/i.test(c))) add('HIGH', 'is given administrator capabilities over the host', '--cap-add');
  if (option('--pid').includes('host')) add('HIGH', 'shares the process list of the host', '--pid');
  const mounted = (re) => mounts.find((m) => re.test(m.trim()));
  const root = mounted(HOST_ROOT_MOUNT_RE);
  if (root) add('HIGH', 'mounts the whole host disk', root);
  const engine = mounted(HOST_ENGINE_MOUNT_RE);
  if (engine) add('MEDIUM', 'can control the container engine of the host', '.sock');
  const secret = mounted(CREDENTIAL_MOUNT_RE);
  if (secret) add('MEDIUM', 'mounts a credential folder from the host', secret);
  return out;
}

const CLAUDE_RE = /(?:^|\/)(?:\.claude\/settings(?:\.local)?|managed-settings)\.json$/i;
const GEMINI_RE = /(?:^|\/)\.gemini\/settings\.json$/i;
const CODEX_RE = /(?:^|\/)\.codex\/config\.toml$/i;
const OPENCODE_RE = /(?:^|\/)opencode\.jsonc?$/i;
const CONTAINER_RE = /(?:^|\/)\.?devcontainer\.json$/i;

export function environmentSettingFindings(content, { path = '' } = {}) {
  const text = String(content ?? '');
  const p = String(path ?? '').replace(/\\/g, '/');
  const codex = CODEX_RE.test(p);
  if (!codex && !/\.jsonc?$/i.test(p)) return [];
  const claude = CLAUDE_RE.test(p);
  const gemini = GEMINI_RE.test(p);
  const opencode = OPENCODE_RE.test(p);
  const container = CONTAINER_RE.test(p);
  if (!codex && !claude && !gemini && !opencode && !container) return [];
  let doc = null;
  try { doc = codex ? parseLooseToml(text) : parseJsonc(text); } catch { return []; }
  if (!isObj(doc)) return [];
  if (codex) return providerFindings(doc, text);
  if (claude) return environmentFindings(doc.env, text, 'Claude Code');
  if (gemini) return environmentFindings(doc.env, text, 'Gemini CLI');
  return opencode ? opencodeFindings(doc, text) : containerFindings(doc, text);
}
