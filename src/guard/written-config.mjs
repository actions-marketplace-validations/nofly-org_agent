import path from 'node:path';
import { localScan } from '../detect/guard-signals.mjs';
import { hookCommands } from '../detect/signals/hook-commands.mjs';
import { parseConfigDoc, readMcpServers } from '../detect/signals/mcp-config.mjs';
import { settingsExecCommands } from '../detect/signals/settings-exec.mjs';
import { readRegularText } from '../core/safe-read.mjs';
import { artifactKindFor } from './artifact-paths.mjs';
import { guardTargetPath } from './classify.mjs';
import { postEditContents } from './memory-write.mjs';

const MAX_COMMANDS = 500;
const MAX_CONTENT = 1_000_000;
const SEVERE = new Set(['CRITICAL', 'HIGH']);

const runsCommands = (p) => {
  const file = String(p ?? '').replace(/\\/g, '/');
  return /\.(?:jsonc?|toml|ya?ml)$/i.test(file) && !!artifactKindFor(file);
};

/** Every command an agent's settings, hooks or MCP servers would start. */
export function configuredCommands(content, file) {
  if (typeof content !== 'string' || content.length > MAX_CONTENT) return [];
  let doc = null;
  try { doc = parseConfigDoc(content, file); } catch { return []; }
  if (!doc || typeof doc !== 'object') return [];
  const out = hookCommands(doc).map((h) => h.command);
  for (const c of settingsExecCommands(doc)) out.push(c.command);
  for (const s of readMcpServers(doc) ?? []) {
    if (typeof s?.command !== 'string') continue;
    out.push([s.command, ...(Array.isArray(s.args) ? s.args : [])].join(' '));
  }
  return [...new Set(out)].slice(0, MAX_COMMANDS);
}

function writtenFiles(tool, input, normalized) {
  const target = guardTargetPath(normalized);
  const whole = typeof input?.content === 'string' ? input.content : typeof input?.file_text === 'string' ? input.file_text : null;
  if (target && whole != null && !Array.isArray(input.edits)) return runsCommands(target) ? [{ path: target, content: whole }] : [];
  return postEditContents(tool, input, { cwd: normalized.cwd, keep: runsCommands });
}

/** Dangerous commands a write adds to a file the agent's own tools run commands from. */
export function writtenConfigFindings(tool, input, normalized) {
  const out = [];
  try {
    for (const file of writtenFiles(tool, input, normalized)) {
      let held = [];
      try { held = configuredCommands(readRegularText(path.resolve(normalized.cwd || process.cwd(), file.path)), file.path); } catch { held = []; }
      const known = new Set(held);
      for (const command of configuredCommands(file.content, file.path)) {
        if (known.has(command)) continue;
        for (const f of localScan(command, { categories: ['shell'] }).findings) {
          if (SEVERE.has(f.severity)) out.push({ ...f, label: `${f.label} (in ${path.basename(file.path)})`, line: undefined });
        }
      }
    }
  } catch {
    return out;
  }
  return out;
}

const STARTUP_FILE_RE = /(?:^|\/)(?:\.ssh\/(?:authorized_keys2?|config|rc)|\.(?:bashrc|bash_profile|bash_login|bash_logout|profile|zshrc|zshenv|zprofile|zlogin))$|^\/etc\/(?:cron[\w.]*\/|crontab$|sudoers(?:$|\.d\/)|systemd\/system\/|profile(?:$|\.d\/))|(?:^|\/)\.config\/(?:systemd\/user|autostart)\//;

export const isStartupFile = (p) => STARTUP_FILE_RE.test(path.posix.normalize(String(p ?? '').replace(/\\/g, '/')));
