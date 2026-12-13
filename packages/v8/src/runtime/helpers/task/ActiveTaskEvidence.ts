import type {
  MutationEvidence,
  RecordedCommandRun,
} from "../../../modules/task-list";
import type { SettleActiveTaskResult } from "../campaign/SettleActiveTask";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";

/** Evidence accumulated while one task row is active. Reset on advance. */
export type ActiveTaskEvidence = {
  read?: string[];
  written?: string[];
  mutations?: MutationEvidence[];
  commands?: RecordedCommandRun[];
};

export type EvidenceStore = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

export const MAX_RECORDED_COMMAND_RUNS = 16;

export function resetActiveTaskEvidence(store: EvidenceStore): void {
  store.setSlice("activeTaskEvidence", {
    read: [],
    written: [],
    mutations: [],
    commands: [],
  } satisfies ActiveTaskEvidence);
}

/** Persist a settled task list, its handoff, and campaign progress stamps. */
export function persistSettleResult(
  store: EvidenceStore,
  result: SettleActiveTaskResult,
): void {
  store.setSlice("taskList", result.taskList);
  if (!result.advanced) return;
  resetActiveTaskEvidence(store);
  store.setSlice("taskHandoffs", result.handoffs satisfies TaskHandoffNote[]);
  const completed = store.getSlice<string[]>("completedPlanStepIds") ?? [];
  const done = result.taskList.items.filter((item) => item.status === "done");
  store.setSlice("completedPlanStepIds", [
    ...new Set([
      ...completed,
      ...done.map((item) => item.sourceRef?.trim() || item.id).filter(Boolean),
    ]),
  ]);
  const priorAdvanced = store.getSlice<string[]>("campaignAdvancedThisTurn") ?? [];
  store.setSlice("campaignAdvancedThisTurn", [
    ...new Set([...priorAdvanced, ...done.map((item) => item.id)]),
  ]);
}
