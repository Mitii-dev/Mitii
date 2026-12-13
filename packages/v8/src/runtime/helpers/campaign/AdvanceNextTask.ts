import type { PlanArtifact } from "../../../modules/planning";
import {
  TaskListPipeline,
  type TaskList,
} from "../../../modules/task-list";
import { syncCampaignStateOnStore, type CampaignStore } from "./SyncCampaignState";
import {
  ensurePhaseAllocation,
  type PhaseAllocationState,
} from "./PhaseAllocation";

function hasOpenWork(taskList: TaskList | undefined): boolean {
  return Boolean(
    taskList?.items.some(
      (item) => item.status === "pending" || item.status === "active",
    ),
  );
}

function activateNextPending(taskList: TaskList): TaskList {
  if (taskList.items.some((item) => item.status === "active")) {
    return taskList;
  }
  const next = taskList.items.find((item) => item.status === "pending");
  if (!next) return taskList;
  return {
    ...taskList,
    items: taskList.items.map((item) =>
      item.id === next.id ? { ...item, status: "active" as const } : item,
    ),
  };
}

/** Activate the next task, then refill the next phase when the current phase drains. */
export function advanceNextTask(input: {
  store: CampaignStore;
  taskList: TaskList;
}): { taskList: TaskList; advancedPhase: boolean; reasonCodes: string[] } {
  let taskList = activateNextPending(input.taskList);
  const reasonCodes: string[] = [];
  if (hasOpenWork(taskList)) {
    input.store.setSlice("taskList", taskList);
    return { taskList, advancedPhase: false, reasonCodes: ["task_next_in_phase"] };
  }

  const plan = input.store.getSlice<PlanArtifact>("planArtifact");
  if (plan) {
    const completed =
      input.store.getSlice<string[]>("completedPlanStepIds") ?? [];
    const refilled = new TaskListPipeline().refillFromPlan(
      taskList,
      plan,
      undefined,
      completed,
    );
    if (refilled.taskList) {
      taskList = activateNextPending(refilled.taskList);
      reasonCodes.push(...refilled.reasonCodes);
    }
  }

  input.store.setSlice("taskList", taskList);
  const sync = syncCampaignStateOnStore({
    store: input.store,
    plan,
    taskList,
  });
  reasonCodes.push(...sync.reasonCodes);

  if (sync.advanced && sync.campaign) {
    const prior = input.store.getSlice<PhaseAllocationState>("phaseAllocation");
    input.store.setSlice(
      "phaseAllocation",
      ensurePhaseAllocation({
        current: prior,
        phaseId: sync.campaign.activePhaseId,
        limits: prior?.limits,
      }),
    );
    input.store.setSlice("phaseStatus", "running");
    reasonCodes.push("phase_allocation_fresh");
  }

  return {
    taskList,
    advancedPhase: sync.advanced,
    reasonCodes: reasonCodes.length > 0 ? reasonCodes : ["task_phase_drained"],
  };
}
