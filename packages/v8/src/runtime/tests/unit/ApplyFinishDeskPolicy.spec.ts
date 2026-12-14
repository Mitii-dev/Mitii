import { describe, expect, it } from "vitest";

import { applyFinishDeskPolicy } from "../../helpers/task/ApplyFinishDeskPolicy";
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
    raw: data,
  };
}

describe("applyFinishDeskPolicy", () => {
  const campaign = {
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    source: "plan" as const,
    purpose: "execution" as const,
    title: "Campaign",
    items: [
      { id: "s1", title: "HTTP desugar", status: "done" as const },
      { id: "s2", title: "Session continuity", status: "pending" as const },
    ],
  };

  it("restores prior campaign on could_not_run soft-pass while on repair desk", () => {
    const repair = sealVerifyRepairDesk({
      failureNote: "Could not run `node --test a.js`",
      failedCommand: "node --test a.js",
    });
    const store = memoryStore({
      taskList: repair,
      priorExecutionTaskList: campaign,
    });

    const result = applyFinishDeskPolicy({
      store,
      mode: "agent",
      sealRepair: false,
      verifyPassed: false,
      finishStatus: "completed",
      agentEvidence: {
        note: "Could not run `node --test a.js`",
        outcome: "could_not_run",
        command: "node --test a.js",
        scope: "selective",
      },
      runnerStatus: "failed",
      runnerReasonCodes: ["verification_unavailable"],
      changedFiles: ["packages/checks/src/builtins/http-check.js"],
      editsLanded: true,
    });

    expect(result.reasonCodes).toContain("tasklist_restored_after_verify_pass");
    expect(store.getSlice("taskList")).toEqual(campaign);
    expect(store.getSlice("priorExecutionTaskList")).toBeUndefined();
    expect(store.getSlice("taskList")?.title).not.toBe(VERIFY_REPAIR_DESK_TITLE);
  });

  it("does not seal when sealRepair is false for env noise", () => {
    const store = memoryStore({ taskList: campaign });
    const result = applyFinishDeskPolicy({
      store,
      mode: "agent",
      sealRepair: false,
      verifyPassed: false,
      finishStatus: "completed",
      agentEvidence: {
        note: "Could not run `node --test a.js`",
        outcome: "could_not_run",
        command: "node --test a.js",
        scope: "selective",
      },
      changedFiles: [],
      editsLanded: false,
    });
    expect(result.reasonCodes).not.toContain("tasklist_sealed_verify_repair");
    expect(store.getSlice("taskList")).toEqual(campaign);
  });

  it("defers seal while campaign still has open items", () => {
    const store = memoryStore({ taskList: campaign });
    const result = applyFinishDeskPolicy({
      store,
      mode: "agent",
      sealRepair: true,
      verifyPassed: false,
      finishStatus: "completed",
      route: "execute",
      agentEvidence: {
        note: "Failed via `node --test a.js` (exit 1)",
        outcome: "failed",
        command: "node --test a.js",
        exitCode: 1,
        scope: "selective",
      },
      changedFiles: ["packages/checks/src/suite.js"],
      editsLanded: true,
    });
    expect(result.reasonCodes).toContain(
      "tasklist_verify_repair_deferred_open_campaign",
    );
    expect(store.getSlice("taskList")).toEqual(campaign);
    expect(store.getSlice("verifyRepairPending")?.title).toBe(
      VERIFY_REPAIR_DESK_TITLE,
    );
  });

  it("skips seal on repository_answer even with no campaign", () => {
    const store = memoryStore({});
    const result = applyFinishDeskPolicy({
      store,
      mode: "agent",
      sealRepair: true,
      verifyPassed: false,
      finishStatus: "completed",
      route: "repository_answer",
      agentEvidence: {
        note: "Failed via `npm test` (exit 1)",
        outcome: "failed",
        command: "npm test",
        exitCode: 1,
        scope: "broad",
      },
      changedFiles: [],
      editsLanded: false,
    });
    expect(result.reasonCodes).toContain(
      "tasklist_verify_repair_skipped_non_execute_route",
    );
    expect(store.getSlice("taskList")).toBeUndefined();
  });

  it("seals repair when campaign has no open items on execute", () => {
    const doneCampaign = {
      ...campaign,
      items: [
        { id: "s1", title: "HTTP desugar", status: "done" as const },
        { id: "s2", title: "Session continuity", status: "done" as const },
      ],
    };
    const store = memoryStore({ taskList: doneCampaign });
    const result = applyFinishDeskPolicy({
      store,
      mode: "agent",
      sealRepair: true,
      verifyPassed: false,
      finishStatus: "completed",
      route: "execute",
      agentEvidence: {
        note: "Failed via `node --test a.js` (exit 1)",
        outcome: "failed",
        command: "node --test a.js",
        exitCode: 1,
        scope: "selective",
      },
      changedFiles: ["packages/checks/src/suite.js"],
      editsLanded: true,
    });
    expect(result.reasonCodes).toContain("tasklist_sealed_verify_repair");
    expect(store.getSlice("taskList")?.title).toBe(VERIFY_REPAIR_DESK_TITLE);
    expect(store.getSlice("priorExecutionTaskList")).toEqual(doneCampaign);
  });

  it("promotes stashed repair after campaign empties", () => {
    const doneCampaign = {
      ...campaign,
      items: [
        { id: "s1", title: "HTTP desugar", status: "done" as const },
        { id: "s2", title: "Session continuity", status: "done" as const },
      ],
    };
    const pending = sealVerifyRepairDesk({
      failureNote: "Failed via `node --test a.js` (exit 1)",
      failedCommand: "node --test a.js",
    });
    const store = memoryStore({
      taskList: doneCampaign,
      verifyRepairPending: pending,
    });
    const result = applyFinishDeskPolicy({
      store,
      mode: "agent",
      sealRepair: false,
      verifyPassed: false,
      finishStatus: "completed",
      route: "execute",
      changedFiles: [],
      editsLanded: false,
    });
    expect(result.reasonCodes).toContain(
      "tasklist_sealed_verify_repair_from_pending",
    );
    expect(store.getSlice("taskList")).toEqual(pending);
    expect(store.getSlice("verifyRepairPending")).toBeUndefined();
  });
});
