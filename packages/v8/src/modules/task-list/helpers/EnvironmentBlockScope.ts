/**
 * Which rows an environment refusal also decides. When this machine refuses a
 * Verify command (missing runtime, OS permission, missing configuration), the
 * same phase's other Verify rows that need the same command, script, or
 * runtime cannot run here either, so the model should not be sent to try.
 */
import type { TaskItem, TaskList } from "../contracts";
import { taskNeedsVerifyEvidence } from "./BindTaskEvidence";
import { commandLineSatisfies, normalizeCommandLine } from "./VerifyEvidence";

const SCRIPT_RUNNERS = new Set(["npm", "pnpm", "yarn", "bun"]);
const PACKAGE_EXECUTORS = new Set(["npx", "pnpx", "bunx", "pnpm dlx", "yarn dlx"]);

/** True for a row the engine blocked because this machine refused its check. */
export function isEnvironmentLimitedRow(item: Pick<TaskItem, "status" | "blockedBy">): boolean {
  return item.status === "blocked" && item.blockedBy === "environment";
}

/**
 * The program a command line starts, without its arguments:
 * `npm run test:profile -- smoke` → `npm run test:profile`, `npx wdio run x` → `npx wdio`.
 */
export function commandProgramKey(line: string): string {
  const tokens = normalizeCommandLine(line).split(" ").filter(Boolean);
  const [first = "", second = "", third = ""] = tokens;
  if (SCRIPT_RUNNERS.has(first)) {
    if (second === "run" || second === "run-script") return `${first} run ${third}`.trim();
    if (second && !second.startsWith("-") && !PACKAGE_EXECUTORS.has(`${first} ${second}`)) {
      return `${first} run ${second}`;
    }
    return `${first} ${second} ${third}`.trim();
  }
  if (PACKAGE_EXECUTORS.has(first)) return `${first} ${second}`.trim();
  return second && !second.startsWith("-") ? `${first} ${second}` : first;
}

function sameCheck(a: string, b: string): boolean {
  return (
    commandLineSatisfies(a, b) ||
    commandLineSatisfies(b, a) ||
    commandProgramKey(a) === commandProgramKey(b)
  );
}

/**
 * Ids of pending Verify rows in the refused row's phase that need the same
 * command, script, or runtime. `sameRuntime` lets the caller add a runtime
 * match (for example two different scripts that both start a browser suite).
 */
export function environmentBlockScope(input: {
  taskList: TaskList;
  refusedTaskId: string;
  command: string;
  sameRuntime?: (verify: string) => boolean;
}): string[] {
  const refused = input.taskList.items.find((item) => item.id === input.refusedTaskId);
  if (!refused) return [];
  return input.taskList.items
    .filter(
      (item) =>
        item.id !== refused.id &&
        item.status === "pending" &&
        item.phaseId === refused.phaseId &&
        taskNeedsVerifyEvidence(item) &&
        item.verify !== undefined &&
        (sameCheck(item.verify, input.command) || input.sameRuntime?.(item.verify) === true),
    )
    .map((item) => item.id);
}
