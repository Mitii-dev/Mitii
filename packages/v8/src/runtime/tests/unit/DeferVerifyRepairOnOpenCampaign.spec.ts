import { describe, expect, it } from "vitest";

import { deferVerifyRepairOnOpenCampaign } from "../../helpers/task/DeferVerifyRepairOnOpenCampaign";
import { VERIFY_REPAIR_DESK_TITLE } from "../../helpers/task/SealVerifyRepairDesk";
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

describe("deferVerifyRepairOnOpenCampaign", () => {
  const campaign = {
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    source: "plan" as const,
    purpose: "execution" as const,
    title: "Campaign",
    items: [
      { id: "s1", title: "Done", status: "done" as const },
      { id: "s2", title: "Open", status: "pending" as const },
    ],
  };

  it("stashes repair and keeps the campaign desk", () => {
    const store = memoryStore({ taskList: campaign });
    const result = deferVerifyRepairOnOpenCampaign({
      store,
      failureNote: "Failed via `node --test a.js` (exit 1)",
      failedCommand: "node --test a.js",
    });
    expect(result.deferred).toBe(true);
    expect(result.reasonCodes).toContain(
      "tasklist_verify_repair_deferred_open_campaign",
    );
    expect(store.getSlice("taskList")).toEqual(campaign);
    expect(store.getSlice("verifyRepairPending")?.title).toBe(
      VERIFY_REPAIR_DESK_TITLE,
    );
  });

  it("does not defer when campaign has no open items", () => {
    const store = memoryStore({
      taskList: {
        ...campaign,
        items: [
          { id: "s1", title: "Done", status: "done" as const },
        ],
      },
    });
    const result = deferVerifyRepairOnOpenCampaign({
      store,
      failureNote: "Failed via `node --test a.js` (exit 1)",
    });
    expect(result.deferred).toBe(false);
    expect(store.getSlice("verifyRepairPending")).toBeUndefined();
  });
});
