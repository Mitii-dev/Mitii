/**
 * After the campaign has no open items, promote a stashed verify-repair desk
 * into the live taskList so the host can offer Fix verification.
 */

import type { TaskList } from "../../../modules/task-list";
import { allowsVerifyRepairSeal } from "./AllowsVerifyRepairSeal";
import { hasOpenExecutionChecklist } from "./HydrateStartTaskList";
import { isVerifyRepairDesk } from "./SealVerifyRepairDesk";

export type PromotePendingVerifyRepairStore = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

export function promotePendingVerifyRepair(input: {
  store: PromotePendingVerifyRepairStore;
  route?: string;
}): { promoted: boolean; reasonCodes: string[] } {
  if (!allowsVerifyRepairSeal(input.route)) {
    return { promoted: false, reasonCodes: [] };
  }

  const pending = input.store.getSlice<TaskList>("verifyRepairPending");
  const currentDesk = input.store.getSlice<TaskList>("taskList");
  if (
    !pending ||
    !isVerifyRepairDesk(pending) ||
    isVerifyRepairDesk(currentDesk) ||
    hasOpenExecutionChecklist(currentDesk)
  ) {
    return { promoted: false, reasonCodes: [] };
  }

  if (currentDesk && currentDesk.items.length > 0) {
    input.store.setSlice("priorExecutionTaskList", currentDesk);
  }
  input.store.setSlice("taskList", pending);
  input.store.setSlice("verifyRepairPending", undefined);
  return {
    promoted: true,
    reasonCodes: ["tasklist_sealed_verify_repair_from_pending"],
  };
}
