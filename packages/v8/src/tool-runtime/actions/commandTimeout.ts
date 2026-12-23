/** Shortest and longest observation window a caller may request, in seconds. */
export const MIN_COMMAND_TIMEOUT_SEC = 1;

/**
 * Time limit for one command call: the caller's requested window, never above
 * the tool's own limit. A caller that only needs a short look at a long-running
 * program asks for a short window instead of waiting out the full limit.
 */
export function resolveCommandTimeoutMs(
  requestedSec: number | undefined,
  limitMs: number,
): number {
  if (requestedSec === undefined) return limitMs;
  return Math.min(limitMs, Math.max(MIN_COMMAND_TIMEOUT_SEC, requestedSec) * 1000);
}

/** Output fields for a command stopped at an interactive prompt. */
export function awaitingInputFields(result: {
  awaitingInput?: boolean;
  promptTail?: string;
}): { awaitingInput?: true; promptTail?: string } {
  if (result.awaitingInput !== true) return {};
  return {
    awaitingInput: true,
    ...(result.promptTail ? { promptTail: result.promptTail } : {}),
  };
}
