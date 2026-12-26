/**
 * Build execute needs a live phase desk before tools run.
 * Plan approval defers derivation, and execute+none skips the plan pipeline.
 */

import type { PlanArtifact } from "../../../modules/planning";
import {
  TaskListPipeline,
  type TaskList,
} from "../../../modules/task-list";
import {
  syncCampaignStateOnStore,
  type CampaignStore,
} from "../campaign/SyncCampaignState";
import { materializeExecutionDesk } from "./MaterializeExecutionDesk";
import { isFastPathDesk } from "./SeedFastPathDesk";

function hasOpenWork(taskList: TaskList | undefined): boolean {
  return Boolean(
    taskList?.items.some(
      (item) => item.status === "pending" || item.status === "active",
    ),
  );
}

/** Plant the next unfinished phase when a carried desk has already drained. */
function refillDrainedPlanDesk(input: {
  store: CampaignStore;
  plan: PlanArtifact;
  current: TaskList;
}): string[] {
  if (hasOpenWork(input.current) || input.current.source !== "plan") {
    return [];
  }
  const completed = [
    ...(input.store.getSlice<string[]>("completedPlanStepIds") ?? []),
    ...input.current.items
      .filter((item) => item.status === "done" || item.status === "skipped")
      .map((item) => item.sourceRef?.trim() || item.id),
  ];
  const refilled = new TaskListPipeline().refillFromPlan(
    input.current,
    input.plan,
    undefined,
    [...new Set(completed.filter(Boolean))],
  );
  if (!refilled.taskList || !hasOpenWork(refilled.taskList)) {
    return refilled.reasonCodes;
  }
  const items = refilled.taskList.items.map((item) => ({ ...item }));
  if (!items.some((item) => item.status === "active")) {
    const next = items.find((item) => item.status === "pending");
    if (next) next.status = "active";
  }
  input.store.setSlice("taskList", { ...refilled.taskList, items });
  return [...refilled.reasonCodes, "tasklist_execute_desk_refilled"];
}

export function ensureExecuteDeskFromPlan(input: {
  store: CampaignStore;
  route?: string;
}): string[] {
  if (input.route !== "execute") return [];
  const plan = input.store.getSlice<PlanArtifact>("planArtifact");
  if (!plan) return [];

  const current = input.store.getSlice<TaskList>("taskList");
  const materialized = materializeExecutionDesk({
    plan,
    current: isFastPathDesk(current) ? undefined : current,
  });
  const reasonCodes = [...materialized.reasonCodes];

  if (materialized.taskList && materialized.taskList.items.length > 0) {
    input.store.setSlice("taskList", materialized.taskList);
    reasonCodes.push("tasklist_execute_desk_ready");
    reasonCodes.push(
      ...refillDrainedPlanDesk({
        store: input.store,
        plan,
        current: materialized.taskList,
      }),
    );
  } else if (materialized.clearedWeak) {
    input.store.setSlice("taskList", undefined);
  }

  const sync = syncCampaignStateOnStore({
    store: input.store,
    plan,
    taskList: input.store.getSlice<TaskList>("taskList"),
  });
  return [...reasonCodes, ...sync.reasonCodes];
}
