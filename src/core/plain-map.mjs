export const table = (rows) => Object.assign(Object.create(null), rows);

export const own = (rows, key) => (Object.hasOwn(rows, key) ? rows[key] : undefined);

export function put(rows, key, value) {
  Object.defineProperty(rows, key, { value, enumerable: true, configurable: true, writable: true });
  return value;
}
