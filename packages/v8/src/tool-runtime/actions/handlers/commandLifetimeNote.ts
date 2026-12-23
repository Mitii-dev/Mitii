import {
  DEFAULT_COMMAND_TIMEOUT_MS,
  MAX_COMMAND_STDIN_CHARS,
} from "../../defaults";

/**
 * Tells the model how long a command call lives and that it cannot answer
 * prompts interactively, so it neither refuses long commands nor waits on
 * questions: calls are bounded and non-interactive.
 */
export function commandLifetimeNote(timeoutMs: number): string {
  return (
    `Each call is stopped after ${timeoutMs / 1000}s ` +
    '(the whole process tree is killed) and returns the output produced so far with reasonCode "timeout" — ' +
    "a command that never exits is safe to run for a bounded look. " +
    "Pass timeoutSec to stop it sooner (for example 5 to watch a long-running program briefly). " +
    "A timeout is not a test failure; do not rerun the same command hoping for a different result. " +
    "Commands are non-interactive: stdin is closed and CI=1 is set. A command that stops at a question " +
    'returns reasonCode "awaiting_input" with the prompt text; rerun it with a non-interactive flag ' +
    `(--yes, --ci, --help) or pass the answers in stdin (max ${MAX_COMMAND_STDIN_CHARS} chars, newline-separated).`
  );
}

export const COMMAND_LIFETIME_NOTE = commandLifetimeNote(DEFAULT_COMMAND_TIMEOUT_MS);
