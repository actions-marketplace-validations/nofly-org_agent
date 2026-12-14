import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'nofly.mjs');

function run(args) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'nofly-numbers-'));
  fs.writeFileSync(path.join(home, 'notes.md'), 'Plain notes, nothing to find here.\n');
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, NO_COLOR: '1', NOFLY_URL: 'http://127.0.0.1:9' };
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: home, env, encoding: 'utf8' });
  fs.rmSync(home, { recursive: true, force: true });
  return { code: r.status, out: r.stdout + r.stderr };
}

const FLAGS = [
  { args: ['corpus', '.'], name: 'chunk-size', good: '500', outOfRange: ['0', '-5', '100001'], range: 'a whole number from 100 to 100000' },
  { args: ['secrets', '.', '--history'], name: 'depth', good: '5', outOfRange: ['0', '-3', '5001'], range: 'a whole number from 1 to 5000' },
  { args: ['provenance', '.'], name: 'since', good: '24', outOfRange: ['0', '-1'], range: 'a number greater than 0' },
];

for (const { args, name, good, outOfRange, range } of FLAGS) {
  test(`--${name} refuses a value it can't use`, () => {
    for (const value of ['abc', '10abc', ...outOfRange]) {
      const { code, out } = run([...args, `--${name}=${value}`]);
      assert.equal(code, 3, `--${name}=${value}: ${out}`);
      assert.ok(out.includes(`✗ --${name} must be ${range} (got ${value}).`), out);
    }
  });

  test(`--${name} takes a good value, and the default when it's missing`, () => {
    for (const extra of [[`--${name}`, good], []]) {
      const { out } = run([...args, ...extra]);
      assert.ok(!out.includes(`--${name} must be`), out);
    }
  });
}

test('corpus uses the chunk size it was given, or 1200 without one', () => {
  assert.match(run(['corpus', '.', '--chunk-size', '500']).out, /chunk size 500\b/);
  assert.match(run(['corpus', '.']).out, /chunk size 1200\b/);
});
