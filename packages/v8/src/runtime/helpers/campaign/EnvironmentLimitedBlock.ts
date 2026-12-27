import {
  matchEnvironmentFailure,
  matchExternalRuntimeRunner,
} from "../../../modules/verification";
import {
  commandLineSatisfies,
  environmentBlockScope,
  isEnvironmentLimitedRow,
  taskNeedsVerifyEvidence,
  type RecordedCommandRun,
  type TaskItem,
  type TaskList,
} from "../../../modules/task-list";

/** What this machine refused, carried on the phase blocker and closeout. */
export interface PhaseBlockerEnvironment {
  /** Environment failure kind (`missing_config`, `browser_runtime`, …) or `approval_budget`. */
  kind: string;
  /** The refusal line from the command output, or why the budget stopped Verify. */
  line: string;
  command: string;
}

export const ENVIRONMENT_LIMITED_BLOCKER_PREFIX = "environment_limited:";

/**
 * The environment refusal behind a Verify row's blocker, if any: the last run
 * of its verify command (or the claimed one) that the environment refused.
 */
export function resolveEnvironmentBlock(input: {
  item: TaskItem;
  commands: readonly RecordedCommandRun[];
  claimedCommand?: string;
}): PhaseBlockerEnvironment | undefined {
  if (!taskNeedsVerifyEvidence(input.item)) return undefined;
  const denied = input.commands.filter((run) => run.environmentDenied !== undefined);
  const declared = [input.item.verify, input.claimedCommand].filter(
    (line): line is string => Boolean(line?.trim()),
  );
  const matches = (run: RecordedCommandRun) =>
    [run.commandLine, run.programLine].some(
      (line) => line !== undefined && declared.some((want) => commandLineSatisfies(line, want)),
    );
  const run = [...denied].reverse().find(matches) ?? denied.at(-1);
  if (!run?.environmentDenied) return undefined;
  return {
    kind: matchEnvironmentFailure(run.environmentDenied)?.kind ?? "environment",
    line: run.environmentDenied,
    command: run.commandLine,
  };
}

/**
 * Block the refused row and every pending Verify row in its phase that needs
 * the same command, script, or live runtime, all marked `blockedBy: environment`.
 */
export function applyEnvironmentBlock(input: {
  taskList: TaskList;
  taskId: string;
  environment: PhaseBlockerEnvironment;
}): { taskList: TaskList; blockedIds: string[] } {
  const runtime = matchExternalRuntimeRunner(input.environment.command);
  const scoped = environmentBlockScope({
    taskList: input.taskList,
    refusedTaskId: input.taskId,
    command: input.environment.command,
    ...(runtime
      ? { sameRuntime: (verify: string) => matchExternalRuntimeRunner(verify)?.kind === runtime.kind }
      : {}),
  });
  const blockedIds = [input.taskId, ...scoped];
  const items = input.taskList.items.map((item) =>
    blockedIds.includes(item.id)
      ? { ...item, status: "blocked" as const, blockedBy: "environment" as const }
      : item,
  );
  return { taskList: { ...input.taskList, items }, blockedIds };
}

/** Verify commands of rows this machine refused, for finish scoring and closeout. */
export function environmentLimitedVerifyCommands(
  taskList: TaskList | undefined,
): string[] {
  return (taskList?.items ?? [])
    .filter(isEnvironmentLimitedRow)
    .map((item) => item.verify?.trim())
    .filter((line): line is string => Boolean(line));
}
