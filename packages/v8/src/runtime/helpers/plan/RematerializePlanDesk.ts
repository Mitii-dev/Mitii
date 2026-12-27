import type { PlanArtifact } from "../../../modules/planning";
import {
  isEnvironmentLimitedRow,
  TaskListPipeline,
  type TaskList,
} from "../../../modules/task-list";
import { syncCampaignStateOnStore, type CampaignStore } from "../campaign/SyncCampaignState";

function hasOpenWork(taskList: TaskList | undefined): boolean {
  return Boolean(
    taskList?.items.some(
      (item) => item.status === "pending" || item.status === "active",
    ),
  );
}

function planStepIds(plan: PlanArtifact): Set<string> {
  return new Set(plan.phases.flatMap((phase) => phase.steps.map((step) => step.id)));
}

function staleOpenRow(taskList: TaskList, ids: ReadonlySet<string>): boolean {
  return taskList.items.some(
    (item) =>
      (item.status === "pending" || item.status === "active") &&
      Boolean(item.sourceRef) &&
      !ids.has(item.sourceRef!),
  );
}

function activateNextPending(taskList: TaskList): TaskList {
  if (taskList.items.some((item) => item.status === "active")) return taskList;
  const next = taskList.items.find((item) => item.status === "pending");
  if (!next) return taskList;
  return {
    ...taskList,
    items: taskList.items.map((item) =>
      item.id === next.id ? { ...item, status: "active" as const } : item,
    ),
  };
}

/**
 * After a phase is detailed, outline step ids disappear. Drop those stale
 * open rows and refill the live desk from the rewritten plan.
 */
export function rematerializePlanDesk(input: {
  store: CampaignStore;
  plan: PlanArtifact;
}): string[] {
  const current = input.store.getSlice<TaskList>("taskList");
  if (!current || current.source !== "plan" || current.purpose === "discovery") {
    return [];
  }

  const ids = planStepIds(input.plan);
  const stale = staleOpenRow(current, ids);
  if (!stale && hasOpenWork(current)) return [];

  const kept = stale
    ? {
        ...current,
        items: current.items.filter(
          (item) =>
            item.status === "done" ||
            item.status === "skipped" ||
            item.status === "blocked" ||
            !item.sourceRef ||
            ids.has(item.sourceRef),
        ),
      }
    : current;

  const completed = [
    ...(input.store.getSlice<string[]>("completedPlanStepIds") ?? []),
    ...kept.items
      .filter(
        (item) =>
          item.status === "done" ||
          item.status === "skipped" ||
          isEnvironmentLimitedRow(item),
      )
      .map((item) => item.sourceRef?.trim() || item.id),
  ];
  const refilled = new TaskListPipeline().refillFromPlan(
    kept,
    input.plan,
    undefined,
    [...new Set(completed.filter(Boolean))],
  );
  if (!refilled.taskList) return refilled.reasonCodes;

  const next = activateNextPending(refilled.taskList);
  if (
    !stale &&
    next.items.map((item) => item.id).join() ===
      current.items.map((item) => item.id).join()
  ) {
    return [];
  }
  if (!hasOpenWork(next) && !stale) return refilled.reasonCodes;

  input.store.setSlice("taskList", next);
  const sync = syncCampaignStateOnStore({
    store: input.store,
    plan: input.plan,
    taskList: next,
  });
  return [
    ...(stale ? ["tasklist_phase_detail_rematerialized"] : []),
    ...refilled.reasonCodes,
    ...sync.reasonCodes,
  ];
}
