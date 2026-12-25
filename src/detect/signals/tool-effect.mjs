// What a call to a tool that is not a shell does: its own name, the action it is asked for and any query it sends.
// The text it carries - a file, a message, a prompt, a search - never counts.

import { codeRemoves, sqlRemoves } from './command-effect.mjs';

const set = (list) => new Set(list.split(' '));

const SEVERE = set('delete destroy drop purge revoke terminate shutdown wipe erase truncate rm unpublish trash');
const PEOPLE = set('member members user users admin admins owner owners collaborator collaborators account accounts');
const MONEY = set('transfer pay payment payments payout refund charge wire withdraw');
const READS = set('get list ls read search find fetch describe show view check lookup query count preview validate verify inspect status estimate quote analyze analyse summarize summarise explain watch export download');
const SEARCHES = set('search find grep glob lookup fetch web docs browse');
const TYPING = set('keys key input text control character command keystrokes');

const ACTION_KEYS = set('action actions operation operations op ops method httpmethod verb command cmd mode intent type kind event');
const NAME_KEYS = set('tool toolname tool_name name function functionname function_name');
const ARGUMENT_KEYS = ['arguments', 'args', 'params', 'parameters', 'input', 'tool_input'];
const CONTENT_KEYS = set('content contents text body message messages description prompt title summary subject comment notes note plan new_string old_string newstring oldstring new_str old_str new_source file_text code_edit diff patch pattern regex question questions answer todos thought html markdown md snippet template instructions reason caption');
const QUERY_KEYS = set('sql query queries statement statements q');
const CODE_KEYS = set('code script javascript js python expression eval source_code');
const LONGEST_VALUE = 300;
const MOST_VALUES = 5000;

export const leafOf = (tool) => String(tool ?? '').replace(/^(?:mcp__.{1,120}?__|MCP:)/, '');
export const wordsOf = (s) => String(s ?? '').replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

const isMcp = (tool) => /^mcp/i.test(String(tool ?? ''));
const nameRemoves = (words) => !READS.has(words[0]) && words.some((w, i) => SEVERE.has(w) || (w === 'remove' && PEOPLE.has(words[i + 1])));

function nameSends(words, tool) {
  if (READS.has(words[0])) return false;
  if (words.some((w) => MONEY.has(w))) return true;
  const at = words.indexOf('send');
  return at >= 0 && isMcp(tool) && !TYPING.has(words[at + 1]);
}

function* fields(value, depth = 0, state = { left: MOST_VALUES }) {
  if (!value || typeof value !== 'object' || depth > 6) return;
  for (const [key, v] of Array.isArray(value) ? value.map((x) => ['', x]) : Object.entries(value)) {
    if (state.left-- <= 0) return;
    yield { key: key.toLowerCase(), raw: key, value: v, owner: value };
    if (v && typeof v === 'object') yield* fields(v, depth + 1, state);
  }
}

const strings = (v) => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 200) : []);

/** Whether the call deletes, sends money or a message, or runs a query or code that removes something. */
export function toolActs(tool, input) {
  const words = wordsOf(leafOf(tool));
  if (nameRemoves(words) || nameSends(words, tool)) return true;
  const searching = words.some((w) => SEARCHES.has(w));
  for (const { key, raw, value, owner } of fields(input)) {
    if (value === true && !searching && nameRemoves(wordsOf(raw)) && !/^(?:no|skip|dont|exclude|include|show|is|has|can|allow)/i.test(raw)) return true;
    for (const v of strings(value)) {
      const short = v.length <= 64;
      if (short && ACTION_KEYS.has(key) && !searching && nameRemoves(wordsOf(v))) return true;
      if (short && NAME_KEYS.has(key) && ARGUMENT_KEYS.some((k) => Object.hasOwn(owner, k)) && (nameRemoves(wordsOf(leafOf(v))) || nameSends(wordsOf(leafOf(v)), 'mcp'))) return true;
      if (key === 'sql' && sqlRemoves(v)) return true;
      if (QUERY_KEYS.has(key) && !searching && (sqlRemoves(v) || (/\bmutation\b/.test(v) && wordsOf(v.slice(0, 20_000)).some((w) => SEVERE.has(w))))) return true;
      if (CODE_KEYS.has(key) && codeRemoves(v)) return true;
    }
  }
  return false;
}

/** The short values that name what the call touches, and nothing it only carries. */
export function toolTargets(tool, input) {
  const out = [leafOf(tool)];
  const skip = (key) => CONTENT_KEYS.has(key) || QUERY_KEYS.has(key);
  const walk = (value, key, depth) => {
    if (out.length > MOST_VALUES || depth > 6 || skip(key)) return;
    if (typeof value === 'string') {
      if (value.length <= LONGEST_VALUE && !value.includes('\n')) out.push(`"${key}":"${value}"`);
    } else if (typeof value === 'number' || typeof value === 'boolean') out.push(`"${key}":${value}`);
    else if (Array.isArray(value)) for (const v of value) walk(v, key, depth + 1);
    else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) walk(v, k.toLowerCase(), depth + 1);
  };
  const glob = /^(?:glob|ls)$/i.test(String(tool ?? '')) && typeof input?.pattern === 'string' ? `"glob":"${input.pattern.slice(0, LONGEST_VALUE)}"` : '';
  if (glob) out.push(glob);
  walk(input, '', 0);
  return out.join(', ');
}
