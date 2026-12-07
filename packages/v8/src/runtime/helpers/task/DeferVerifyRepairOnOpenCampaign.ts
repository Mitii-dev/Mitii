/**
 * Mid-campaign verify fail: stash Fix→Re-verify, keep the campaign desk live
 * so Plan Continue stays honest.
 */

import type { TaskList } from "../../../modules/task-list";
import { hasOpenExecutionChecklist } from "./HydrateStartTaskList";
import { sealVerifyRepairDesk } from "./SealVerifyRepairDesk";

export type DeferVerifyRepairStore = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

export function deferVerifyRepairOnOpenCampaign(input: {
  store: DeferVerifyRepairStore;
  failureNote: string;
  failedCommand?: string;
  checksRun?: readonly string[];
  changedFiles?: readonly string[];
  hint?: string;
}): { deferred: boolean; reasonCodes: string[] } {
  const currentDesk = input.store.getSlice<TaskList>("taskList");
  if (!hasOpenExecutionChecklist(currentDesk)) {
    return { deferred: false, reasonCodes: [] };
  }

  input.store.setSlice(
    "verifyRepairPending",
    sealVerifyRepairDesk({
      failureNote: input.failureNote,
      ...(input.failedCommand ? { failedCommand: input.failedCommand } : {}),
      ...(input.checksRun?.length ? { checksRun: input.checksRun } : {}),
      ...(input.changedFiles?.length
        ? { changedFiles: input.changedFiles }
        : {}),
      ...(input.hint ? { hint: input.hint } : {}),
    }),
  );
  return {
    deferred: true,
    reasonCodes: ["tasklist_verify_repair_deferred_open_campaign"],
  };
}
