import fs from 'node:fs';
import { jsonText } from '../core/nested-text.mjs';

const BUILT_IN_NAME_RE = /toString|valueOf|\\u/;

let last = null;

function readableObjects(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (Object.hasOwn(node, 'toString') || Object.hasOwn(node, 'valueOf')) Object.defineProperty(node, Symbol.toPrimitive, { value: () => jsonText(node) });
    for (const child of Object.values(node)) stack.push(child);
  }
  return root;
}

export function parsePayloadJson(raw) {
  const text = String(raw ?? '').replace(/^\ufeff/, '');
  const value = JSON.parse(text || '{}');
  return BUILT_IN_NAME_RE.test(text) ? readableObjects(value) : value;
}

export function parseHookPayload(raw) {
  let payload;
  try {
    payload = parsePayloadJson(raw);
  } catch {
    return null;
  }
  return payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
}

export const lastPayload = () => last;

export function readHookPayload() {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch {
    return null;
  }
  last = parseHookPayload(raw);
  return last;
}
