import { EXIT_USAGE } from './exit-codes.mjs';
import { red } from './terminal.mjs';

export function clampInt(v, def, min, max) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

// A numeric flag the user typed: a value that isn't a number (`abc`, `10abc`)
// or is out of range exits with a usage error instead of quietly becoming
// another value. A missing flag is null, so the caller keeps its default.
// `positive` takes any number above 0, with no upper bound.
export function numberFlag(flags, name, { min, max, integer = false, positive = false }) {
  if (flags[name] === undefined) return null;
  const text = String(flags[name]).trim();
  const value = Number(text);
  const fits = positive ? value > 0 : value >= min && value <= max;
  if (text === '' || !Number.isFinite(value) || !fits || (integer && !Number.isInteger(value))) {
    const range = positive ? 'greater than 0' : `from ${min} to ${max}`;
    console.error(red(`✗ --${name} must be ${integer ? 'a whole number' : 'a number'} ${range} (got ${flags[name]}).`));
    process.exit(EXIT_USAGE);
  }
  return value;
}
