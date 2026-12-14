import { DEFAULT_COMMAND_TIMEOUT_MS } from "../../defaults";

/**
 * Tells the model how long a command call lives, so it does not refuse
 * commands that never exit or take a while: they are bounded, not hung.
 */
export const COMMAND_LIFETIME_NOTE =
  `Each call is stopped after ${DEFAULT_COMMAND_TIMEOUT_MS / 1000}s ` +
  '(the whole process tree is killed) and returns the output produced so far with reasonCode "timeout" — ' +
  "a command that never exits is safe to run for a bounded look. " +
  "Pass timeoutSec to stop it sooner (for example 5 to watch a long-running program briefly). " +
  "A timeout is not a test failure; do not rerun the same command hoping for a different result.";
