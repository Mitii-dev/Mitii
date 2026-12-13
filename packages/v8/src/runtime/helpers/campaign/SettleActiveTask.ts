import {
  bindTaskEvidence,
  type MutationEvidence,
  type TaskList,
} from "../../../modules/task-list";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";
import { advanceTaskWithHandoff } from "../handoff/AdvanceTaskWithHandoff";
import { appendTaskHandoff } from "../handoff/AppendTaskHandoff";
import { advanceNextTask } from "./AdvanceNextTask";
import type { CampaignStore } from "./SyncCampaignState";

export interface SettleActiveTaskInput {
  taskList: TaskList;
  handoffs?: readonly TaskHandoffNote[];
  mutations?: readonly MutationEvidence[];
  changedPaths?: readonly string[];
  verifyPassed?: boolean;
  verifyUnavailable?: boolean;
  blocked?: boolean;
  editsLanded?: boolean;
  writtenPaths?: readonly string[];
  priorPaths?: readonly string[];
  priorMutations?: readonly MutationEvidence[];
  doneSummary?: string;
  /** Agent outcome already validated by `evaluatePhaseOutcome`. */
  outcomeAccepted?: boolean;
  store?: CampaignStore;
}

export interface SettleActiveTaskResult {
  taskList: TaskList;
  handoffs: TaskHandoffNote[];
  advanced: boolean;
  reasonCodes: string[];
}

/** Settle the active task from evidence, then pick the next task or phase. */
export function settleActiveTask(
  input: SettleActiveTaskInput,
): SettleActiveTaskResult {
  const active = input.taskList.items.find((item) => item.status === "active");
  if (!active) {
    return {
      taskList: input.taskList,
      handoffs: [...(input.handoffs ?? [])],
      advanced: false,
      reasonCodes: ["task_settle_no_active"],
    };
  }

  const evidence = bindTaskEvidence({
    item: active,
    mutations: input.mutations,
    changedPaths: input.changedPaths,
    verifyPassed: input.verifyPassed,
    verifyUnavailable: input.verifyUnavailable,
    blocked: input.blocked,
    editsLanded: input.editsLanded,
    writtenPaths: input.writtenPaths,
    priorPaths: input.priorPaths,
    priorMutations: input.priorMutations,
    outcomeAccepted: input.outcomeAccepted,
  });
  if (!evidence.settled) {
    return {
      taskList: input.taskList,
      handoffs: [...(input.handoffs ?? [])],
      advanced: false,
      reasonCodes: [evidence.reasonCode],
    };
  }

  const advanced = advanceTaskWithHandoff({
    taskList: input.taskList,
    action: "complete",
    doneSummary:
      input.doneSummary ??
      `Settled ${(input.changedPaths ?? []).slice(0, 4).join(", ") || evidence.reasonCode}`,
    artifactsWritten: [...(input.changedPaths ?? [])].slice(0, 16),
  });

  let taskList = advanced.taskList;
  const reasonCodes = ["task_settle_advanced", evidence.reasonCode, ...advanced.reasonCodes];
  if (input.store) {
    if (active.sourceRef) {
      const prior =
        input.store.getSlice<string[]>("completedPlanStepIds") ?? [];
      input.store.setSlice("completedPlanStepIds", [
        ...new Set([...prior, active.sourceRef]),
      ]);
    }
    const next = advanceNextTask({ store: input.store, taskList });
    taskList = next.taskList;
    reasonCodes.push(...next.reasonCodes);
  }

  return {
    taskList,
    handoffs: appendTaskHandoff(input.handoffs, advanced.note),
    advanced: true,
    reasonCodes,
  };
}
