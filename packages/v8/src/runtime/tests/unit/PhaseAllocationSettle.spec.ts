import { describe, expect, it } from "vitest";

import { bindTaskEvidence } from "../../../modules/task-list";
import { finishTaskCampaign } from "../../helpers/campaign/FinishTaskCampaign";
import {
  phaseAllocationExhausted,
  phaseAllocationLimitsFromExecuteBudget,
  planCampaignAllocationLimits,
  recordPhaseAllocation,
  resumePhaseAllocation,
  startPhaseAllocation,
} from "../../helpers/campaign/PhaseAllocation";
import { carryTaskBrief } from "../../helpers/campaign/CarryTaskBrief";
import { settleActiveTask } from "../../helpers/campaign/SettleActiveTask";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

const list = {
  schemaVersion: TASK_LIST_SCHEMA_VERSION,
  source: "plan" as const,
  purpose: "execution" as const,
  items: [
    {
      id: "t1",
      title: "Write login",
      status: "active" as const,
      write: ["src/login.ts"],
    },
    {
      id: "t2",
      title: "Write session",
      status: "pending" as const,
      write: ["src/session.ts"],
    },
  ],
};

describe("evidence settle and phase allocation", () => {
  it("settles the active task when write evidence matches", () => {
    const result = settleActiveTask({
      taskList: list,
      changedPaths: ["src/login.ts"],
      editsLanded: true,
    });
    expect(result.advanced).toBe(true);
    expect(result.taskList.items[0]?.status).toBe("done");
    expect(result.taskList.items[1]?.status).toBe("active");
  });

  it("keeps blocked work incomplete", () => {
    const blocked = bindTaskEvidence({
      item: { ...list.items[0]!, status: "blocked" },
      changedPaths: ["src/login.ts"],
      blocked: true,
    });
    expect(blocked.settled).toBe(false);
    expect(
      finishTaskCampaign({
        ...list,
        items: [{ ...list.items[0]!, status: "blocked" }],
      }).complete,
    ).toBe(false);
  });

  it("gives each phase a fresh allocation and pauses when X ends", () => {
    let allocation = startPhaseAllocation({
      phaseId: "phase-change",
      limits: { maxModelCalls: 2, maxToolCalls: 8, maxLoopIterations: 8 },
      nowMs: 1_000,
    });
    allocation = recordPhaseAllocation(allocation, { modelCalls: 2 });
    expect(phaseAllocationExhausted(allocation, 1_100)).toBe("model_calls");

    const resumed = resumePhaseAllocation(allocation, 2_000);
    expect(resumed.phaseId).toBe("phase-change");
    expect(resumed.modelCalls).toBe(0);
    expect(resumed.status).toBe("running");

    const next = startPhaseAllocation({
      phaseId: "phase-verify",
      limits: allocation.limits,
      nowMs: 3_000,
    });
    expect(next.phaseId).toBe("phase-verify");
    expect(next.modelCalls).toBe(0);
  });

  it("keeps the raised phase allocation when the execute share is smaller", () => {
    const limits = planCampaignAllocationLimits({
      executeBudget: { maxModelCalls: 40, maxToolCalls: 80 },
      run: { maxModelCalls: 64, maxToolCalls: 128 },
      grant: { maxToolCalls: 70, maxWallTimeMs: 90_000 },
    });
    expect(limits.maxModelCalls).toBe(48);
    expect(limits.maxLoopIterations).toBe(48);
    expect(limits.maxToolCalls).toBe(96);
    expect(limits.maxWallTimeMs).toBe(20 * 60 * 1000);
  });

  it("uses the current execute budget as one phase allocation", () => {
    const limits = phaseAllocationLimitsFromExecuteBudget({
      executeBudget: { maxModelCalls: 40, maxToolCalls: 80 },
      run: { maxModelCalls: 64, maxToolCalls: 128 },
      grant: { maxToolCalls: 70, maxWallTimeMs: 90_000 },
    });
    expect(limits.maxModelCalls).toBe(40);
    expect(limits.maxToolCalls).toBe(70);
    expect(limits.maxLoopIterations).toBe(40);
    expect(limits.maxWallTimeMs).toBe(90_000);

    const allocation = startPhaseAllocation({
      phaseId: "phase-change",
      limits,
    });
    expect(allocation.limits.maxModelCalls).toBe(40);
    const brief = carryTaskBrief(list, allocation);
    expect(brief).toContain("Remaining allocation: 40 model calls");
    expect(brief).toContain("wall time");
    expect(brief).toContain("Write only the active brief paths");
  });
});
