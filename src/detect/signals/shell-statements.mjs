// A shell command as the statements a shell would run, in order. Commands inside a substitution come before
// the statement that uses them. Anything this reader does not follow throws Unread, so a caller never
// mistakes half a command for the whole of it.

import { table } from '../../core/plain-map.mjs';

const LONGEST = 100_000;
const LONGEST_OUTPUT = 400_000;
const DEEPEST = 12;
const NAME_RE = /[A-Za-z_]\w*/y;
const ASSIGN_RE = /^([A-Za-z_]\w*)(?:\[[^\]]*\])?\+?=/;
const DECLARES = new Set(['export', 'declare', 'typeset', 'local', 'readonly']);
const LEADS = new Set(['{', '}', 'then', 'else', 'elif', 'do', 'if', 'while', 'until', '!', 'time', 'coproc', 'fi', 'done']);
const ESCAPES = table({ n: '\n', t: '\t', r: '\r', a: '', b: '', e: '', f: '', v: ' ' });

/** Stands in a word for a part only a run would tell. */
export const UNKNOWN = '\u0001';

export class Unread extends Error {}

const unread = () => {
  throw new Unread('unread');
};

function ansiText(s) {
  return s.replace(/\\(?:x([0-9a-fA-F]{1,2})|u([0-9a-fA-F]{1,4})|([0-7]{1,3})|([^]))/g, (_, hex, uni, oct, one) => {
    if (hex ?? uni) return String.fromCharCode(parseInt(hex ?? uni, 16));
    if (oct) return String.fromCharCode(parseInt(oct, 8) & 255);
    return ESCAPES[one] ?? one;
  });
}

class Reader {
  constructor(s, options, shared, depth) {
    this.s = s;
    this.i = 0;
    this.windows = !!options.windows;
    this.options = options;
    this.shared = shared;
    this.depth = depth;
  }

  grow(text) {
    this.shared.produced += text.length;
    if (this.shared.produced > LONGEST_OUTPUT) unread();
    return text;
  }

  inner(text) {
    if (this.depth >= DEEPEST) unread();
    const reader = new Reader(text, this.options, this.shared, this.depth + 1);
    reader.statements('');
  }

  /** Reads `$…` or a backtick at the cursor. Returns the text it stands for, or null where only a run would tell. */
  expansion() {
    const { s } = this;
    if (s[this.i] === '`') {
      let text = '';
      for (this.i++; s[this.i] !== '`'; this.i++) {
        if (this.i >= s.length) unread();
        if (s[this.i] === '\\' && /[`$\\]/.test(s[this.i + 1] ?? '')) this.i++;
        text += s[this.i];
      }
      this.i++;
      this.inner(text);
      return null;
    }
    const next = s[this.i + 1];
    if (next === '(') {
      if (s[this.i + 2] === '(') {
        this.arithmetic(this.i + 3);
        return null;
      }
      this.nested(this.i + 2);
      return null;
    }
    if (next === '{') {
      if (this.depth >= DEEPEST) unread();
      this.depth++;
      const text = this.braced();
      this.depth--;
      return text;
    }
    NAME_RE.lastIndex = this.i + 1;
    const name = NAME_RE.exec(s)?.[0];
    if (name) {
      this.i += 1 + name.length;
      const known = this.shared.vars.get(name);
      return known === undefined ? null : this.grow(known);
    }
    if (/[@*#?$!0-9-]/.test(next ?? '')) {
      this.i += 2;
      return null;
    }
    this.i++;
    return '$';
  }

  nested(from) {
    if (this.depth >= DEEPEST) unread();
    const outer = this.depth;
    this.depth++;
    this.i = from;
    this.statements(')');
    this.depth = outer;
  }

  arithmetic(from) {
    let open = 2;
    for (this.i = from; open > 0; this.i++) {
      const c = this.s[this.i];
      if (c === undefined) unread();
      if (c === '$' && this.s[this.i + 1] === '(') {
        this.expansion();
        this.i--;
      } else if (c === '(') open++;
      else if (c === ')') open--;
    }
  }

  braced() {
    const { s } = this;
    const start = this.i;
    this.i += 2;
    NAME_RE.lastIndex = this.i;
    const name = NAME_RE.exec(s)?.[0] ?? '';
    this.i += name.length;
    const operator = /^:?[-=+]/.exec(s.slice(this.i, this.i + 2))?.[0] ?? '';
    this.i += operator.length;
    let text = '';
    let literal = true;
    for (let open = 1; ; ) {
      const c = s[this.i];
      if (c === undefined) unread();
      if (c === '$' || c === '`') {
        const part = this.expansion();
        if (part === null) literal = false;
        else text += part;
        continue;
      }
      if (c === '\\') {
        text += s[this.i + 1] ?? '';
        this.i += 2;
        continue;
      }
      if (c === '{') open++;
      if (c === '}' && --open === 0) break;
      if (c !== '"' && c !== "'") text += c;
      this.i++;
    }
    this.i++;
    const known = this.shared.vars.get(name);
    if (!operator) return s[start + 2 + name.length] === '}' && known !== undefined ? this.grow(known) : null;
    if (operator.endsWith('+')) return literal ? this.grow(text) : null;
    if (known !== undefined) return this.grow(known);
    return literal && text ? this.grow(text) : null;
  }

  /** The text of a double-quoted stretch, up to `closer` (or the end where there is none). */
  quoted(closer) {
    const { s } = this;
    const word = { v: '', open: false };
    for (;;) {
      const c = s[this.i];
      if (c === undefined) {
        if (closer) unread();
        return word;
      }
      if (c === closer) {
        this.i++;
        return word;
      }
      if (c === (this.windows ? '`' : '\\')) {
        const next = s[this.i + 1];
        if (next === undefined) {
          if (closer) unread();
          this.i++;
          return word;
        }
        if (next === '\n' && !this.windows) this.i += 2;
        else {
          word.v += this.windows || /["\\$`]/.test(next) ? next : c + next;
          this.i += 2;
        }
      } else if (c === '$' || (c === '`' && !this.windows)) {
        const part = this.expansion();
        if (part === null) word.open = true;
        word.v += part ?? UNKNOWN;
      } else {
        word.v += c;
        this.i++;
      }
    }
  }

  heredoc(h) {
    const { s } = this;
    const lines = [];
    for (;;) {
      if (this.i >= s.length) break;
      const end = s.indexOf('\n', this.i);
      const raw = s.slice(this.i, end < 0 ? s.length : end).replace(/\r$/, '');
      const line = h.dash ? raw.replace(/^\t+/, '') : raw;
      this.i = end < 0 ? s.length : end + 1;
      if (line === h.word.v) break;
      lines.push(line);
    }
    const text = lines.join('\n');
    if (h.word.q || !/[$`\\]/.test(text)) return h.st.fed.push(text);
    if (this.depth >= DEEPEST) unread();
    const reader = new Reader(text, this.options, this.shared, this.depth + 1);
    h.st.fed.push(reader.quoted('').v);
  }

  statements(closer) {
    const { s, shared, windows } = this;
    const { out } = shared;
    const fresh = (joiner) => ({ joiner, words: [], redirects: [], fed: [] });
    let st = fresh('');
    let w = null;
    let redirect = null;
    let waiting = [];
    let parens = 0;
    let cases = 0;
    let pattern = false;
    let condition = false;
    const word = () => (w ??= { v: '', q: false, open: false });

    const endStatement = (joiner) => {
      if (redirect) unread();
      if (st.words.length || st.redirects.length || st.fed.length) {
        this.remember(st);
        out.push(st);
        if (out.length > 20_000) unread();
      }
      st = fresh(joiner);
    };
    const endWord = () => {
      if (!w) return;
      const done = w;
      w = null;
      done.open ||= done.v.includes(UNKNOWN);
      if (pattern) {
        if (done.v === 'esac' && !done.q) {
          pattern = false;
          cases--;
        }
        return;
      }
      if (redirect) {
        if (redirect.startsWith('<<') && redirect !== '<<<') waiting.push({ st, word: done, dash: redirect === '<<-' });
        else if (redirect === '<<<') st.fed.push(done.v);
        else st.redirects.push({ op: redirect, target: done });
        redirect = null;
        return;
      }
      if (!done.q && st.words.length === 0) {
        if (LEADS.has(done.v)) return;
        if (done.v === '[[') condition = true;
        if (done.v === 'esac' && cases) cases--;
      }
      if (condition && done.v === ']]') condition = false;
      st.words.push(done);
      if (st.words.length === 3 && st.words[0].v === 'case' && done.v === 'in' && !done.q) {
        cases++;
        pattern = true;
        endStatement('\n');
      }
    };

    while (this.i < s.length) {
      const c = s[this.i];
      if (c === ' ' || c === '\t' || c === '\r') {
        endWord();
        this.i++;
      } else if (c === '\n') {
        endWord();
        this.i++;
        const bodies = waiting;
        waiting = [];
        for (const h of bodies) this.heredoc(h);
        const rest = /^[ \t]{0,40}-/.test(s.slice(this.i, this.i + 41));
        if (!pattern && !condition && !(rest && st.words.length)) endStatement(!st.words.length && st.joiner === '|' ? '|' : '\n');
      } else if (c === '#' && !w) {
        const end = s.indexOf('\n', this.i);
        this.i = end < 0 ? s.length : end;
      } else if (c === (windows ? '`' : '\\')) {
        const next = s[this.i + 1];
        if (next === undefined) unread();
        this.i += 2;
        if (next === '\n') continue;
        if (next === '\r' && s[this.i] === '\n') {
          this.i++;
          continue;
        }
        word().v += next;
      } else if (c === "'") {
        const end = s.indexOf("'", this.i + 1);
        if (end < 0) unread();
        word().v += s.slice(this.i + 1, end);
        w.q = true;
        this.i = end + 1;
      } else if (c === '"') {
        this.i++;
        const part = this.quoted('"');
        word().v += part.v;
        w.q = true;
        w.open ||= part.open;
      } else if (c === '$' && s[this.i + 1] === "'") {
        let end = this.i + 2;
        while (end < s.length && s[end] !== "'") end += s[end] === '\\' ? 2 : 1;
        if (end >= s.length) unread();
        word().v += ansiText(s.slice(this.i + 2, end));
        w.q = true;
        this.i = end + 1;
      } else if (c === '$' && s[this.i + 1] === '"') this.i++;
      else if (c === '$' || c === '`') {
        const first = !w;
        const part = this.expansion();
        if (part === null) {
          word().open = true;
          w.v += UNKNOWN;
        } else {
          const pieces = part.split(/[ \t\n]+/);
          pieces.forEach((piece, k) => {
            if (k) endWord();
            if (piece || (first && pieces.length === 1)) word().v += piece;
          });
        }
      } else if (pattern) {
        if (c === ')') {
          endWord();
          if (!pattern) {
            if (closer === ')' && !parens) {
              this.i++;
              return endStatement('');
            }
          } else pattern = false;
        } else if (c === '|') endWord();
        else if (c !== '(') word().v += c;
        this.i++;
      } else if (condition && !(w?.v === ']]' && /[;&|)]/.test(c))) {
        word().v += c;
        this.i++;
      } else if ((c === '<' || c === '>') && s[this.i + 1] === '(' && !windows) {
        const w0 = w;
        this.nested(this.i + 2);
        w = w0;
        word().open = true;
        w.v += UNKNOWN;
        w.piped = true;
      } else if (c === '(') {
        if (w && s[this.i + 1] === ')') {
          w = null;
          this.i += 2;
        } else if (w && ASSIGN_RE.test(w.v) && w.v.endsWith('=')) {
          this.i++;
          parens++;
          w = null;
        } else if (w && /[!@*+?]$/.test(w.v)) {
          const end = s.indexOf(')', this.i);
          if (end < 0) unread();
          w.v += s.slice(this.i, end + 1);
          this.i = end + 1;
        } else if (!w && s[this.i + 1] === '(' && !windows) this.arithmetic(this.i + 2);
        else {
          endWord();
          endStatement(st.words.length ? '\n' : st.joiner);
          parens++;
          this.i++;
        }
      } else if (c === ')') {
        endWord();
        this.i++;
        if (waiting.length) unread();
        endStatement('\n');
        if (parens) parens--;
        else if (closer === ')') return undefined;
        else unread();
      } else if (windows && (c === '{' || c === '}')) {
        endWord();
        endStatement('\n');
        this.i++;
      } else if (c === '<' || c === '>' || (c === '&' && s[this.i + 1] === '>')) {
        const op = /^(?:&>>?|<<<|<<-?|<>|>>|>\||[<>]&|[<>])/.exec(s.slice(this.i, this.i + 3))[0];
        if (w && !w.q && !w.open && /^\d+$/.test(w.v)) w = null;
        endWord();
        if (redirect) unread();
        redirect = op;
        this.i += op.length;
      } else if (c === ';' || c === '&' || c === '|') {
        endWord();
        const op = /^(?:;;&|;;|;&|&&|\|\||\|&|[;&|])/.exec(s.slice(this.i, this.i + 3))[0];
        this.i += op.length;
        endStatement(op.startsWith('|') && op !== '||' ? '|' : op);
        if (cases && (op.startsWith(';;') || op === ';&')) pattern = true;
      } else {
        word().v += c;
        this.i++;
      }
    }
    endWord();
    if (closer || waiting.length || condition) unread();
    endStatement('');
    return undefined;
  }

  remember(st) {
    const first = st.words[0];
    if (!first) return;
    const from = DECLARES.has(first.v) ? 1 : 0;
    const named = st.words.slice(from);
    const loop = first.v === 'for' && st.words[2]?.v === 'in' ? st.words : null;
    if (loop) {
      if (loop.length === 4 && !loop[3].open) this.shared.vars.set(loop[1].v, loop[3].v);
      else this.shared.vars.delete(loop[1].v);
      return;
    }
    if (!from && !named.every((x) => ASSIGN_RE.test(x.v))) return;
    for (const x of named) {
      const m = ASSIGN_RE.exec(x.v);
      if (!m) continue;
      const value = x.v.slice(m[0].length);
      if (x.open || value.length > 2000 || m[0].includes('+') || m[0].includes('[')) this.shared.vars.delete(m[1]);
      else this.shared.vars.set(m[1], value);
    }
  }
}

/** Every statement of a command: its words, redirects, the text fed to it, and how it is joined to the one before. */
export function shellStatements(command, options = {}) {
  const s = String(command ?? '');
  if (s.length > LONGEST || s.includes('\0')) unread();
  const shared = { out: [], vars: new Map(), produced: 0 };
  new Reader(s, options, shared, 0).statements('');
  return shared.out;
}
