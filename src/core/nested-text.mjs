export function nestedText(value) {
  const parts = [];
  const stack = [value];
  while (stack.length) {
    const node = stack.pop();
    if (typeof node === 'string') parts.push(node);
    else if (Array.isArray(node)) for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
    else if (node && typeof node === 'object') {
      const keys = Object.keys(node);
      for (let i = keys.length - 1; i >= 0; i--) stack.push(node[keys[i]], keys[i]);
    } else if (node != null) parts.push(String(node));
  }
  return parts.join('\n');
}

export function jsonText(value) {
  try {
    return JSON.stringify(value) ?? '';
  } catch {
    return nestedText(value);
  }
}
