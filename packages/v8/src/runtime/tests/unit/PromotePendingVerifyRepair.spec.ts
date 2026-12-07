import { describe, expect, it } from "vitest";

import { promotePendingVerifyRepair } from "../../helpers/task/PromotePendingVerifyRepair";
import {
  sealVerifyRepairDesk,
  VERIFY_REPAIR_DESK_TITLE,
} from "../../helpers/task/SealVerifyRepairDesk";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

function memoryStore(seed: Record<string, unknown> = {}) {
  const data = new Map<string, unknown>(Object.entries(seed));
  return {
    getSlice: <T>(key: string) => data.get(key) as T | undefined,
    setSlice: (key: string, value: unknown) => {
      if (value === undefined) data.delete(key);
      else data.set(key, value);
    },
  };
}

describe("promotePendingVerifyRepair", () => {
  const doneCampaign = {
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    source: "plan" as const,
    purpose: "execution" as const,
    title: "Campaign",
    items: [{ id: "s1", title: "Done", status: "done" as const }],
  };

  it("promotes stashed repair when campaign is exhausted", () => {
    const pending = sealVerifyRepairDesk({
      failureNote: "Failed via `node --test a.js` (exit 1)",
      failedCommand: "node --test a.js",
    });
    const store = memoryStore({
      taskList: doneCampaign,
      verifyRepairPending: pending,
    });
    const result = promotePendingVerifyRepair({
      store,
      route: "execute",
    });
    expect(result.promoted).toBe(true);
    expect(store.getSlice("taskList")?.title).toBe(VERIFY_REPAIR_DESK_TITLE);
    expect(store.getSlice("verifyRepairPending")).toBeUndefined();
    expect(store.getSlice("priorExecutionTaskList")).toEqual(doneCampaign);
  });

  it("skips promote on review routes", () => {
    const pending = sealVerifyRepairDesk({
      failureNote: "Failed via `npm test` (exit 1)",
    });
    const store = memoryStore({
      taskList: doneCampaign,
      verifyRepairPending: pending,
    });
    const result = promotePendingVerifyRepair({
      store,
      route: "repository_answer",
    });
    expect(result.promoted).toBe(false);
    expect(store.getSlice("taskList")).toEqual(doneCampaign);
  });
});
