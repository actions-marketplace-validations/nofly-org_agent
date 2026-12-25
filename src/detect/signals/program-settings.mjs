// Settings whose value is a program: Git, npm, pnpm and Yarn start it on a later, ordinary command.
// One judge reads the value, whichever way the setting is given.

import { own, table } from '../../core/plain-map.mjs';
import { isEverydayGitValue } from './everyday-programs.mjs';

const LONGEST = 4000;
const MOST_STATEMENTS = 200;
const MOST_NESTED = 20;

const SHARED_RE = /(?:^|[\s'"=:!])(?:\/tmp\/|\/var\/tmp\/|\/private\/tmp\/|\/dev\/shm\/|~\/\.cache\/|\$TMPDIR|\$\{TMPDIR)/i;
const RELATIVE_RE = /^(?!\/|~|[A-Za-z]:|\$)[\w.@+-]*\//;
const SLOT_RE = /<[A-Za-z][^<>\n]{0,60}>/g;

const words = (list) => new Set(list.split(' '));
const INTERPRETERS = words('sh bash zsh dash ash ksh fish pwsh powershell python node perl ruby eval');
const FETCHERS = words('curl wget nc ncat netcat socat telnet source .');
const LEADS = words('{ } ! if then else elif fi do done while until test [ [[ exec command env sudo nohup time');
const QUERIES = words('cd git gh glab pwd dirname basename cat which command type brew date uname whoami hostname id mktemp cygpath wslpath realpath readlink echo printf tput test');

export const inSharedFolder = (value) => SHARED_RE.test(value);

const baseName = (word) => word.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase();

function closingParen(s, from) {
  let depth = 0;
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return i;
  }
  return -1;
}

export function readCommand(s, from = 0) {
  const out = { words: [], inner: [], writes: false, end: s.length };
  let word = null;
  let quoted = false;
  const substitution = (i) => {
    const end = s[i] === '`' ? s.indexOf('`', i + 1) : closingParen(s, i + 1);
    if (end < 0) return -1;
    out.inner.push(s.slice(s[i] === '`' ? i + 1 : i + 2, end));
    word = (word ?? '') + s.slice(i, end + 1);
    return end;
  };
  const close = () => {
    if (word !== null) out.words.push(word);
    word = null;
  };
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && (!quoted || /["\\$`\n]/.test(s[i + 1] ?? ''))) {
      if (!quoted && /\w/.test(s[i + 1] ?? '')) word = (word ?? '') + c;
      else if (s[++i] !== '\n') word = (word ?? '') + (s[i] ?? '');
    } else if (c === '`' || (c === '$' && s[i + 1] === '(')) {
      const end = substitution(i);
      if (end < 0) { out.end = i; break; }
      i = end;
    } else if (c === '"') {
      quoted = !quoted;
      word ??= '';
    } else if (quoted) word += c;
    else if (c === "'") {
      const end = s.indexOf("'", i + 1);
      if (end < 0) { out.end = i; break; }
      word = (word ?? '').replace(/\$$/, '') + s.slice(i + 1, end);
      i = end;
    } else if (c === '>' || c === '<') {
      if (/^\d$/.test(word ?? '')) word = null;
      close();
      const target = /^(?:>>?|>&|<{1,3})[ \t]{0,20}([^\s;&|()<>]{0,200})/.exec(s.slice(i, i + 230));
      if (c === '>' && !/^["']?(?:\/dev\/(?:null|stdout|stderr)|&?\d|-)["']?$/.test(target?.[1] ?? '')) out.writes = true;
      i += Math.max(target?.[0].length ?? 1, 1) - 1;
    } else if (/[;&|()\n]/.test(c)) { out.end = i; break; }
    else if (c === ' ' || c === '\t' || c === '\r') close();
    else if (c === '#' && word === null) { out.end = i; break; }
    else word = (word ?? '') + c;
  }
  close();
  return out;
}

function statementsIn(code) {
  const out = [];
  for (let at = 0; at < code.length && out.length < MOST_STATEMENTS; ) {
    const read = readCommand(code, at);
    if (read.words.length || read.inner.length || read.writes) out.push(read);
    at = read.end + 1;
  }
  return out;
}

function headOf(list) {
  let i = 0;
  while (i < list.length - 1 && (LEADS.has(list[i]) || /^[A-Za-z_]\w*=/.test(list[i]))) i++;
  return { head: list[i] ?? '', more: list.length - i - 1 };
}

function runsCode(code) {
  const statements = statementsIn(code.replace(SLOT_RE, 'x'));
  let fetches = false;
  for (const { words: list, inner, writes } of statements) {
    if (writes) return 'CRITICAL';
    if (inner.some((s) => statementsIn(s).some((st) => !QUERIES.has(headOf(st.words).head)))) return 'CRITICAL';
    const { head, more } = headOf(list);
    const name = baseName(head).replace(/^python[\d.]+$/, 'python');
    if (more > 0 && INTERPRETERS.has(name)) return 'CRITICAL';
    if (statements.length > 1 && RELATIVE_RE.test(head)) return 'CRITICAL';
    if (FETCHERS.has(name)) fetches = true;
  }
  return fetches ? (statements.length > 1 ? 'CRITICAL' : 'HIGH') : null;
}

export function programRisk(value, { everywhere = false } = {}) {
  const v = value.trim().replace(/^!\s*/, '');
  if (!v) return null;
  if (inSharedFolder(v)) return 'CRITICAL';
  const risk = v.length > LONGEST ? null : runsCode(v);
  if (risk) return risk;
  return everywhere && RELATIVE_RE.test(v) ? 'HIGH' : null;
}

const PROGRAM_KEY_RE = /^(?:core\.(?:pager|editor|sshcommand|fsmonitor|askpass)|sequence\.editor|diff\.external|(?:mergetool|difftool)\..+\.cmd|diff\..+\.textconv|filter\..+\.(?:clean|smudge|process)|merge\..+\.driver|credential\.(?:.+\.)?helper|uploadpack\.packobjectshook|pager\.[\w-]+|interactive\.difffilter)$/i;
const FOLDER_KEY_RE = /^(?:core\.hookspath|init\.templatedir)$/i;
const INCLUDE_KEY_RE = /^include(?:if\..+)?\.path$/i;

const SSH_EXEC_OPTION_RE = /\b(?:ProxyCommand|LocalCommand|PermitLocalCommand|KnownHostsCommand|Match|Include|PKCS11Provider|SecurityKeyProvider|XAuthLocation|ProxyUseFdpass|RemoteCommand)\b/i;
const PLAIN_SSH_RE = /^(?:[\w.\\/:~-]*[\\/])?ssh(?:\.exe)?(?:\s+(?:-[46AaCNnqTtvXxY]+|-[iJlp]\s*\S+|-o\s*\S+|-F\s*(?:\/dev\/null|none)(?!\S)))*$/;

export function plainSsh(value) {
  const v = String(value ?? '').trim();
  return PLAIN_SSH_RE.test(v) && !SSH_EXEC_OPTION_RE.test(v) && !/[;&|`<>(){}]/.test(v.replace(/\$\{\w+\}/g, '$V'));
}

function gitRisk(key, value, everywhere) {
  if (key.length > 400 || !value.trim() || isEverydayGitValue(key, value)) return null;
  if (INCLUDE_KEY_RE.test(key)) return 'HIGH';
  if (FOLDER_KEY_RE.test(key)) {
    const inner = readCommand(`"${value}"`).inner;
    return inSharedFolder(`${value}/`) || inner.some((s) => !/^\s*(?:pwd|git|dirname|cd)\b/.test(s)) ? 'CRITICAL' : null;
  }
  if (/^alias\./i.test(key)) return /^\s*!/.test(value) ? programRisk(value, { everywhere }) : null;
  if (!PROGRAM_KEY_RE.test(key)) return null;
  if (!/^core\.sshcommand$/i.test(key)) return programRisk(value, { everywhere });
  if (plainSsh(value)) return inSharedFolder(value.trim().split(/\s/)[0]) ? 'CRITICAL' : null;
  return programRisk(value, { everywhere }) ?? (SSH_EXEC_OPTION_RE.test(value) ? 'HIGH' : null);
}

export function gitSetting(key, value, everywhere = false) {
  const severity = gitRisk(key, value, everywhere);
  if (!severity) return null;
  const alias = /^alias\./i.test(key);
  return {
    vector: 'git-config',
    key: key.replace(/^(credential)\..+\.(helper)$/i, '$1.$2').slice(0, 120),
    governs: alias ? `git ${key.slice(6, 80)}` : 'every later git command that reaches this hook',
    severity,
    value,
    detail: `The Git setting "${key}" is "${value.slice(0, 200)}". Git starts this value itself, so an ordinary later git command runs it.`,
  };
}

const PACKAGE_GOVERNS = table({
  'script-shell': 'every npm run script',
  'node-options': 'every node process npm starts',
  'onload-script': 'every npm command',
  yarnpath: 'every yarn command',
  git: 'every install of a package from a git address',
  'node-gyp': 'every install that builds a native package',
  'init-module': 'every npm init',
  shell: 'every npm explore',
  editor: 'every npm edit',
  viewer: 'every npm help',
  browser: 'every npm command that opens a page',
});
const FLAGS = words('script-shell node-options onload-script git node-gyp init-module');
const PRELOAD_RE = /(?:^|\s)(?:--(?:require|import|loader|experimental-loader)(?:=|\s)|-r\s)\s{0,20}["']?([^\s"']{1,400})/g;
const SHELL_NAME_RE = /^(?:(?:ba|z|da|a|k|fi)?sh|pwsh|powershell|cmd)$/;
const YARN_RELEASE_RE = /^(?:\.\/)?\.yarn\/releases\/yarn-[\w.-]+\.c?js$/i;

const packageName = (name) => {
  const low = name.replace(/^["']|["']$/g, '').toLowerCase().replaceAll('_', '-');
  return low === 'yarn-path' ? 'yarnpath' : low;
};

function packageRisk(name, value) {
  const v = value.trim();
  if (!v || v.length > LONGEST) return null;
  if (name === 'node-options') {
    const files = [...v.matchAll(PRELOAD_RE)].map((m) => m[1]);
    if (files.some(inSharedFolder)) return 'CRITICAL';
    return files.some((f) => /^(?:\.{1,2}\/|\/|~\/)/.test(f)) ? 'HIGH' : null;
  }
  const risk = programRisk(v, { everywhere: true });
  const program = baseName(v);
  if (name === 'script-shell' || name === 'shell') return SHELL_NAME_RE.test(program) && risk === null ? null : risk ?? (/^[~/]/.test(v) ? 'HIGH' : null);
  if (name === 'yarnpath') return YARN_RELEASE_RE.test(v) ? null : risk ?? (/^[~/]/.test(v) ? 'HIGH' : null);
  if (name === 'git' || name === 'node-gyp') return risk ?? (/^[~/]/.test(v) && program.replace(/\.js$/, '') !== name ? 'HIGH' : null);
  return risk;
}

export function packageSetting(name, value) {
  const key = packageName(name);
  const governs = own(PACKAGE_GOVERNS, key);
  const severity = governs ? packageRisk(key, value) : null;
  if (!severity) return null;
  return {
    vector: 'package-config',
    key,
    governs,
    severity,
    value,
    detail: `The package manager setting "${key}" is "${value.slice(0, 200)}". It is started for ${governs}, before the project's own code.`,
  };
}

const GIT_VALUE_FLAGS = words('-C --git-dir --work-tree --namespace');
const CONFIG_VALUE_FLAGS = words('-f --file --blob --type --default --value --comment');
const READS_RE = /^(?:--(?:get|get-all|get-regexp|get-urlmatch|get-color|get-colorbool|unset|unset-all|list|edit|remove-section|rename-section)|-[lez])$/;
const READ_VERBS = words('get unset list edit remove-section rename-section');

function given(text) {
  const eq = text.indexOf('=');
  return eq < 1 ? null : { key: text.slice(0, eq), value: text.slice(eq + 1) };
}

function gitCommand(list, valueOf) {
  const out = [];
  const add = (s, everywhere) => s && out.push(gitSetting(s.key, s.value, everywhere));
  const named = (text) => {
    const s = given(text ?? '');
    if (s) add({ key: s.key, value: valueOf(s.value) ?? '' });
  };
  let i = 0;
  for (; i < list.length && list[i].startsWith('-'); i++) {
    if (list[i] === '-c') add(given(list[++i] ?? ''));
    else if (list[i] === '--config-env') named(list[++i]);
    else if (list[i].startsWith('--config-env=')) named(list[i].slice(13));
    else if (GIT_VALUE_FLAGS.has(list[i])) i++;
  }
  const verb = list[i++];
  if (verb === 'clone') {
    for (; i < list.length; i++) if (list[i] === '-c' || list[i] === '--config') add(given(list[++i] ?? ''));
    return out;
  }
  if (verb !== 'config') return out;
  let everywhere = false;
  const plain = [];
  for (; i < list.length && plain.length < 2; i++) {
    if (plain.length || !list[i].startsWith('-')) {
      if (!plain.length && list[i] === 'set') continue;
      if (!plain.length && READ_VERBS.has(list[i])) return out;
      plain.push(list[i]);
    } else if (READS_RE.test(list[i])) return out;
    else if (/^--(?:global|system)$/.test(list[i])) everywhere = true;
    else if (CONFIG_VALUE_FLAGS.has(list[i])) i++;
  }
  if (plain.length === 2) add({ key: plain[0], value: plain[1] }, everywhere);
  return out;
}

function packageCommand(manager, list) {
  const out = [];
  const plain = [];
  for (let i = 0; i < list.length && list[i] !== '--'; i++) {
    const flag = /^--([A-Za-z][\w-]{0,40})(?:=|$)/.exec(list[i]);
    const name = flag ? packageName(flag[1]) : '';
    const isValue = plain.length > 1 && packageName(plain[plain.length - 1]) === 'node-options';
    if (!list[i].startsWith('-') || isValue) plain.push(list[i]);
    else if (FLAGS.has(name)) out.push(packageSetting(name, flag[0].endsWith('=') ? list[i].slice(flag[0].length) : list[i + 1] ?? ''));
  }
  const at = /^(?:config|c)$/.test(plain[0] ?? '') && plain[1] === 'set' ? 2 : plain[0] === 'set' && manager !== 'yarn' ? 1 : 0;
  if (!at) return out;
  for (let i = at; i < plain.length; i++) {
    const pair = given(plain[i]);
    out.push(pair ? packageSetting(pair.key, pair.value) : packageSetting(plain[i], plain[++i] ?? ''));
  }
  return out;
}

const COMMAND_RE = /(?<![\w.@$-])(git|npm|pnpm|yarn)(?:\.exe|\.cmd)?(?=[ \t])/g;
const GIT_NEAR_RE = /(?:^|\s)(?:-c|config|--config|--config-env)(?=[\s=])/;
const PACKAGE_NEAR_RE = /script[-_]shell|node[-_](?:options|gyp)|onload[-_]script|init[-_]module|yarn-?path|\b(?:git|shell|editor|viewer|browser)\b/i;

export function commandSettings(text, valueOf = () => undefined) {
  const out = [];
  let nested = 0;
  let until = 0;
  for (const m of text.matchAll(COMMAND_RE)) {
    if (m.index < until && ++nested > MOST_NESTED) continue;
    const line = text.slice(m.index + m[0].length, m.index + m[0].length + LONGEST);
    if (!(m[1] === 'git' ? GIT_NEAR_RE : PACKAGE_NEAR_RE).test(line)) continue;
    const { words: list, end } = readCommand(line);
    until = Math.max(until, m.index + m[0].length + end);
    out.push(...(m[1] === 'git' ? gitCommand(list, valueOf) : packageCommand(m[1], list)));
  }
  return out.filter(Boolean);
}

const PARAMETER_RE = /'([\w.:/-]{1,200})(?:=([^']{0,4000})'|'='([^']{0,4000})')/g;

export function variableSettings(values) {
  const out = [];
  for (const [name, value] of values) {
    const pair = /^GIT_CONFIG_KEY_(\d{1,4})$/.exec(name);
    const npm = /^p?npm_config_(\w{1,40})$/i.exec(name) ?? /^(yarn_yarn_path)$/i.exec(name);
    if (pair) out.push(gitSetting(value, values.get(`GIT_CONFIG_VALUE_${pair[1]}`) ?? ''));
    else if (name === 'GIT_CONFIG_PARAMETERS') for (const m of value.matchAll(PARAMETER_RE)) out.push(gitSetting(m[1], m[2] ?? m[3] ?? ''));
    else if (npm) out.push(packageSetting(/^yarn/i.test(npm[1]) ? 'yarnpath' : npm[1], value));
  }
  return out.filter(Boolean);
}

const PACKAGE_FILE_RE = /(?:^|[\\/])(?:\.?npmrc|\.yarnrc(?:\.ya?ml)?)$/i;
const PNPM_FILE_RE = /(?:^|[\\/])pnpm-workspace\.ya?ml$/i;
const PNPM_READS = words('script-shell node-options');
const GIT_FILE_RE = /(?:^|[\\/])(?:\.gitconfig|\.git[\\/]config|\.config[\\/]git[\\/]config)$/;
const ENTRY_RE = /^["']?([A-Za-z][\w-]{0,40})["']?(?:[ \t]{0,20}[=:][ \t]{0,20}|[ \t]{1,20})(\S.*)$/;

const bareValue = (told) => {
  const end = /^["']/.test(told) ? told.indexOf(told[0], 1) : -1;
  return end > 0 ? told.slice(1, end) : told.replace(/[ \t][#;].*$/, '').trim();
};

const pnpmName = (name) => (name === 'scriptShell' ? 'script-shell' : name === 'nodeOptions' ? 'node-options' : packageName(name));

export function packageFileExec(content, path) {
  const file = String(path ?? '');
  const pnpm = PNPM_FILE_RE.test(file);
  if (!pnpm && !PACKAGE_FILE_RE.test(file)) return [];
  const worst = new Map();
  const lines = String(content ?? '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const m = raw.length > LONGEST ? null : ENTRY_RE.exec(raw.trim());
    if (!m || (pnpm && !PNPM_READS.has(pnpmName(m[1])))) continue;
    const s = packageSetting(pnpmName(m[1]), bareValue(m[2]));
    if (s && worst.get(s.key)?.severity !== 'CRITICAL') worst.set(s.key, { ...s, line: i + 1 });
  }
  return [...worst.values()];
}

const WRITES_RE = /(?:>|\btee[ \t]+(?:-a[ \t]+)?)[ \t]*["']?([^\s"';|&<>()]{1,300})/g;
const HEREDOC_RE = /<<-?[ \t]{0,20}["'\\]?([A-Za-z_]\w{0,39})/;
const PRINTS_RE = /\b(echo|printf)(?=[ \t])/g;

function printedOn(line) {
  const out = [];
  for (const m of line.matchAll(PRINTS_RE)) {
    const list = readCommand(line, m.index + m[0].length).words;
    while (/^-[neE]{1,3}$/.test(list[0] ?? '')) list.shift();
    const text = m[1] === 'printf' && list.length > 1 && list[0].includes('%s') ? list.slice(1).join('\n') : list.join(' ');
    out.push(text.replaceAll('\\n', '\n').replaceAll('\\t', '\t'));
  }
  return out;
}

export function writtenConfigs(text) {
  if (!/npmrc|yarnrc|pnpm-workspace|gitconfig|git\/config/.test(text)) return [];
  const out = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > LONGEST) continue;
    const target = [...line.matchAll(WRITES_RE)].map((m) => m[1]).find((f) => GIT_FILE_RE.test(f) || PACKAGE_FILE_RE.test(f) || PNPM_FILE_RE.test(f));
    const doc = HEREDOC_RE.exec(line);
    const body = [];
    if (doc) for (i++; i < lines.length && lines[i].trim() !== doc[1]; i++) body.push(lines[i]);
    if (target) out.push({ path: target, git: GIT_FILE_RE.test(target), content: [...printedOn(line), ...body].join('\n') });
  }
  return out;
}
