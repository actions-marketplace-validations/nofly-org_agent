import { nestedText } from '../core/nested-text.mjs';
import { boundedLocalScan } from '../detect/signals/scan.mjs';
import { envFlag, resolveAgentFlag } from './options.mjs';
import { lastPayload } from './payload.mjs';

function dangerLeft() {
  const payload = lastPayload();
  if (!payload || /^(?:0|false)$/i.test(process.env.NOFLY_GUARD_LOCAL ?? '')) return null;
  try {
    const scan = boundedLocalScan(nestedText(payload.tool_response ?? payload));
    return scan.verdict === 'BLOCK' ? scan.top.label : null;
  } catch {
    return null;
  }
}

export function strictOnCrash(run, refuse, what) {
  return async (flags) => {
    try {
      return await run(flags);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (envFlag('NOFLY_GUARD_STRICT')) {
        refuse(resolveAgentFlag(flags), `NoFly ${what} failed (${message.slice(0, 200)}); blocked by fail-closed policy.`);
      }
      const danger = dangerLeft();
      if (danger) refuse(resolveAgentFlag(flags), `Blocked on-machine by NoFly: ${danger}. The full screen failed on this call (${message.slice(0, 200)}).`);
      throw error;
    }
  };
}
