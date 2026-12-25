import { parseJsonc } from '../../core/jsonc.mjs';
import { parseToml } from '../../core/toml-lite.mjs';
import { parseYaml } from '../../core/yaml-lite.mjs';

const MAX_CHARS = 1024 * 1024;
const MOST_COMPARED = 64 * 1024 * 1024;
const SHORTEST_VALUE = 6;

const LETTER_ESCAPE_RE = /\\(?:u00([2-7][0-9A-Fa-f])|x([2-7][0-9A-Fa-f])|U000000([2-7][0-9A-Fa-f])|[\s\S])/g;
const ANY_LETTER_ESCAPE_RE = /\\(?:u00[2-7]|x[2-7]|U000000[2-7]|\/)/;
const YAML_QUOTED_RE = /(?<![^\s:,[{(-])"(?:[^"\\]|\\[\s\S])*"/g;
const TOML_STRING_RE = /"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:[^"\\\n]|\\.)*"|'[^'\n]*'|#[^\n]*/g;
const FRONTMATTER_RE = /^(---[^\S\n]*\r?\n)([\s\S]*?)(?=\r?\n---[^\S\n]*(?:\r?\n|$))/;

export const withoutByteOrderMark = (text) => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

function formatOf(path, text) {
  const p = String(path ?? '');
  if (/\.toml$/i.test(p)) return 'toml';
  if (/\.ya?ml$/i.test(p)) return 'yaml';
  if (/\.md[cx]?$/i.test(p)) return text.startsWith('---') ? 'frontmatter' : null;
  return /\.(?:json[5cl]?|ndjson|code-workspace)$/i.test(p) || /^\s*[[{]/.test(text) ? 'json' : null;
}

const plainLetters = (text) => text.replace(LETTER_ESCAPE_RE, (all, u, x, long) => {
  const hex = u ?? x ?? long;
  if (hex === undefined) return all === '\\/' ? '/' : all;
  const code = parseInt(hex, 16);
  return code === 0x22 || code === 0x5c || code === 0x7f ? all : String.fromCharCode(code);
});

function plainText(text, format) {
  if (!format || !ANY_LETTER_ESCAPE_RE.test(text)) return text;
  if (format === 'json') return plainLetters(text);
  if (format === 'frontmatter') return text.replace(FRONTMATTER_RE, (all, head, body) => head + plainText(body, 'yaml'));
  return text.replace(format === 'toml' ? TOML_STRING_RE : YAML_QUOTED_RE, (token) => (token[0] === '"' ? plainLetters(token) : token));
}

function documentOf(text, format) {
  try {
    if (format === 'json') return text.includes('\\') ? parseJsonc(text) : null;
    if (format === 'toml') return text.includes('\\') ? parseToml(text) : null;
    if (format === 'yaml') return parseYaml(text);
    return format === 'frontmatter' ? parseYaml(FRONTMATTER_RE.exec(text)?.[2] ?? '') : null;
  } catch {
    return null;
  }
}

function stringsIn(doc) {
  const out = new Set();
  const stack = [doc];
  while (stack.length) {
    const node = stack.pop();
    if (typeof node === 'string') {
      if (node.length >= SHORTEST_VALUE) out.add(node);
    } else if (node && typeof node === 'object') {
      const kids = Object.values(node);
      for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]);
    }
  }
  return out;
}

function placeOf(text, value, from) {
  const word = /[\w./:@-]{4,60}/.exec(value)?.[0];
  if (!word) return from;
  const at = text.indexOf(word, from);
  return at >= 0 ? at : from;
}

export function configReadings(text, path) {
  if (text.length > MAX_CHARS) return { plain: text, values: null };
  const format = formatOf(path, text);
  if (!format) return { plain: text, values: null };
  const plain = plainText(text, format);
  const doc = documentOf(plain, format);
  if (!doc) return { plain, values: null };

  const parts = [];
  const lines = [];
  let compared = 0;
  let at = 0;
  let line = 1;
  for (const value of stringsIn(doc)) {
    compared += plain.length;
    if (compared <= MOST_COMPARED && plain.includes(value)) continue;
    const next = compared <= MOST_COMPARED ? placeOf(plain, value, at) : at;
    for (let i = plain.indexOf('\n', at); i >= 0 && i < next; i = plain.indexOf('\n', i + 1)) line++;
    at = next;
    parts.push(value);
    for (let i = value.split('\n').length; i > 0; i--) lines.push(line);
  }
  return { plain, values: parts.length ? { text: parts.join('\n'), lineOf: (n) => lines[n - 1] } : null };
}
