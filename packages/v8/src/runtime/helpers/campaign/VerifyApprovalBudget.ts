import { taskNeedsVerifyEvidence, type TaskList } from "../../../modules/task-list";
import type { ActiveTaskEvidence, EvidenceStore } from "../task/ActiveTaskEvidence";
import { blockActiveTask } from "./RecordPhaseOutcome";

/** Store slice counting outside-workspace approval asks during one Verify row. */
export const VERIFY_APPROVAL_BUDGET_SLICE = "verifyApprovalBudget" as const;

/** Approval asks with no new passing check in between before Verify stops. */
export const VERIFY_APPROVAL_BUDGET_LIMIT = 3;

export const VERIFY_APPROVAL_BUDGET_REASON = "verify_approval_budget_exhausted" as const;

export interface VerifyApprovalBudgetRecord {
  taskId: string;
  count: number;
  /** Passing runs on the row when the count was last taken; a new pass resets the count. */
  passedRuns: number;
}

export interface VerifyApprovalBudgetVerdict {
  counted: boolean;
  count: number;
  /** True once Verify keeps reaching outside the workspace without a new pass. */
  exhausted: boolean;
  taskId?: string;
}

function passedRuns(evidence: ActiveTaskEvidence | undefined): number {
  return (evidence?.commands ?? []).filter(
    (run) => run.exitCode === 0 && run.environmentDenied === undefined,
  ).length;
}

/**
 * Count an approval ask for a command outside the workspace while the active
 * row needs Verify evidence. A check that keeps needing the machine beyond the
 * workspace is the environment, not the change; the caller stops asking.
 */
export function trackVerifyApproval(input: {
  store: EvidenceStore;
  risk: string | undefined;
}): VerifyApprovalBudgetVerdict {
  const idle = { counted: false, count: 0, exhausted: false };
  if (input.risk !== "outside_workspace") return idle;
  const active = input.store
    .getSlice<TaskList>("taskList")
    ?.items.find((item) => item.status === "active");
  if (!active || !taskNeedsVerifyEvidence(active)) return idle;
  const passes = passedRuns(input.store.getSlice<ActiveTaskEvidence>("activeTaskEvidence"));
  const prior = input.store.getSlice<VerifyApprovalBudgetRecord>(VERIFY_APPROVAL_BUDGET_SLICE);
  const count =
    prior?.taskId === active.id && prior.passedRuns === passes ? prior.count + 1 : 1;
  input.store.setSlice(VERIFY_APPROVAL_BUDGET_SLICE, {
    taskId: active.id,
    count,
    passedRuns: passes,
  } satisfies VerifyApprovalBudgetRecord);
  return {
    counted: true,
    count,
    exhausted: count >= VERIFY_APPROVAL_BUDGET_LIMIT,
    taskId: active.id,
  };
}

/** Record the active Verify row (and rows needing the same check) as environment-limited. */
export function exhaustVerifyApprovalBudget(input: {
  store: EvidenceStore;
  taskId: string;
  command: string;
}): string[] {
  const taskList = input.store.getSlice<TaskList>("taskList");
  input.store.setSlice(VERIFY_APPROVAL_BUDGET_SLICE, undefined);
  if (!taskList) return [];
  const line = `Verify asked ${VERIFY_APPROVAL_BUDGET_LIMIT} times to run commands outside the workspace with no passing check in between.`;
  return blockActiveTask({
    store: input.store,
    taskList,
    taskId: input.taskId,
    summary: line,
    blocker: VERIFY_APPROVAL_BUDGET_REASON,
    environment: { kind: "approval_budget", line, command: input.command },
  });
}
