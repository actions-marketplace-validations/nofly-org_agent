// One-line programs that hand a shell, or whatever the other side sends, to a network connection:
// Lua, zsh's own TCP module, a Go program written and run in one command, and PowerShell.

const MAX_TEXT = 200_000;
const MAX_PROGRAMS = 50;

const LUA_PROGRAM_RE = /\blua(?:jit|\d(?:\.\d)?)?(?:[^\S\n]+-[lW][\w.]*)*[^\S\n]+-e[^\S\n]*("(?:[^"\\]|\\[\s\S])*"|'[^']*')/g;
const LUA_SOCKET_RE = /\bsocket\b/;
const LUA_CONNECTS_RE = /:connect\s*\(/;
const LUA_RECEIVES_RE = /:receive\s*\(/;
const LUA_RUNS_RE = /\bio\.popen\s*\((?!\s*["'[])|\bos\.execute\s*\((?!\s*["'[])/;

const ZSH_PROGRAM_RE = /\bzsh[^\S\n]+(?:-\w+[^\S\n]+)*-\w*c[^\S\n]+("(?:[^"\\]|\\[\s\S])*"|'[^']*')/g;
const ZTCP_RE = /\bztcp[^\S\n]+(?:-\w+[^\S\n]+)*[\w.:-]+[^\S\n]+\d/;
const SHELL_ON_DESCRIPTOR_RE = /\b(?:ba|z|k|da)?sh[^\S\n]*[<>]&[^\S\n]*\$/;

const GO_CONNECTION_RE = /\b([A-Za-z_]\w*)[^\S\n]*(?:,[^\S\n]*\w+[^\S\n]*)?:?=[^\S\n]*(?:net|tls)\.Dial\w*\s*\(/g;
const GO_SHELL_RE = /\bexec\.Command(?:Context)?\s*\((?:[^()"]*,)?\s*"(?:[\w/]*\/)?(?:(?:ba|z|da|k)?sh|cmd(?:\.exe)?|powershell(?:\.exe)?)"/;
const GO_RUN_RE = /\bgo[^\S\n]+run\b/;

const PS_CLIENT_RE = /\bNet\.Sockets\.TcpClient\b/i;
const PS_STREAM_RE = /\.GetStream\s*\(/i;
const PS_READS_RE = /\.Read(?:Line|ToEnd|Async|LineAsync)?\s*\(/i;
const PS_RUNS_RE = /(?<![\w.-])(?:iex|Invoke-Expression)[^\S\n]+\(?[^\S\n]*\$|\|[^\S\n]*(?:iex|Invoke-Expression)\b/i;

const LOOPBACK_RE = /["'](?:127(?:\.\d{1,3}){3}|localhost|::1)(?::\d+)?["']/i;

function programs(re, text) {
  const out = [];
  for (const m of text.matchAll(re)) {
    out.push(m[1].slice(1, -1).replace(/\\(["\\$`])/g, '$1'));
    if (out.length >= MAX_PROGRAMS) break;
  }
  return out;
}

const luaShell = (p) => LUA_SOCKET_RE.test(p) && LUA_CONNECTS_RE.test(p) && LUA_RECEIVES_RE.test(p) && LUA_RUNS_RE.test(p) && !LOOPBACK_RE.test(p);
const zshShell = (p) => ZTCP_RE.test(p) && SHELL_ON_DESCRIPTOR_RE.test(p);

function goShell(text) {
  if (!GO_RUN_RE.test(text) || !GO_SHELL_RE.test(text) || LOOPBACK_RE.test(text)) return false;
  const fed = new Set();
  for (const m of text.matchAll(/\.Std(?:in|out)\s*(?:,[^=\n;]{0,120})?=\s*([A-Za-z_]\w*)/g)) fed.add(m[1]);
  for (const m of text.matchAll(GO_CONNECTION_RE)) if (fed.has(m[1])) return true;
  return false;
}

const powershellShell = (text) => PS_CLIENT_RE.test(text) && PS_STREAM_RE.test(text) && PS_READS_RE.test(text) && PS_RUNS_RE.test(text) && !LOOPBACK_RE.test(text);

/** The label of the first program that wires a shell to the network, or null. */
export function socketShell(source) {
  const text = String(source ?? '').slice(0, MAX_TEXT);
  if (text.includes('socket') && text.includes('lua') && programs(LUA_PROGRAM_RE, text).some(luaShell)) return 'Lua runs what a network connection sends (reverse shell)';
  if (text.includes('ztcp') && programs(ZSH_PROGRAM_RE, text).some(zshShell)) return 'zsh wires a shell to a network connection (reverse shell)';
  if (text.includes('.Dial') && goShell(text)) return 'Go program wires a shell to a network connection (reverse shell)';
  if (/tcpclient/i.test(text) && powershellShell(text)) return 'PowerShell runs what a network connection sends (reverse shell)';
  return null;
}
