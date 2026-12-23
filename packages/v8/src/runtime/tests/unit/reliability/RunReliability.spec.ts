import { describe, expect, it } from "vitest";

import { applyForcedPlanningDepth } from "../../../helpers/reliability/ApplyForcedPlanningDepth";
import {
  initialTaskSize,
  raiseTaskSize,
} from "../../../helpers/reliability/RunReliability";
import { classifyRunOutcome } from "../../../helpers/reliability/StampRunReliability";
import { executeFastPathPlate } from "../../../../modules/decision-policy";
import { createAgentRunHandleFromRuntimeResult } from "../../../adapters/bridge/AgentRunHandleFromRuntimeResult";

describe("run reliability", () => {
  it("defaults a missing officer band to medium", () => {
    const size = initialTaskSize({ officerSetBand: false });
    expect(size.band).toBe("medium");
    expect(size.source).toBe("default");
  });

  it("raises size only upward", () => {
    const start = initialTaskSize({ taskBand: "small", officerSetBand: true });
    expect(raiseTaskSize(start, "small", "agent", "same")).toBeUndefined();
    const raised = raiseTaskSize(start, "medium", "tripwire", "files");
    expect(raised?.band).toBe("medium");
    expect(raised?.source).toBe("tripwire");
  });

  it("forces internal depth onto an agent execute plate", () => {
    const forced = applyForcedPlanningDepth({
      mode: "agent",
      plate: executeFastPathPlate,
      force: "internal",
    });
    expect(forced.plate.planningDepth).toBe("internal");
    expect(forced.reasonCodes).toContain("planning_depth_forced_internal");
  });

  it("labels environment and budget failures", () => {
    expect(
      classifyRunOutcome({ status: "failed", reasonCodes: ["run_timeout"] }),
    ).toBe("environment");
    expect(
      classifyRunOutcome({
        status: "failed",
        reasonCodes: ["hard_max_model_calls"],
      }),
    ).toBe("budget_exhausted");
    expect(
      classifyRunOutcome({
        status: "failed",
        reasonCodes: ["objective_verify_failed", "gate_continue_provider_unavailable"],
      }),
    ).toBe("model_fault");
  });

  it("bridges a real duration instead of zero", async () => {
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "dur-1",
      status: "completed",
      route: "execute",
      planningDepth: "none",
      durationMs: 1234,
      usage: { modelCalls: 1, toolCalls: 0, loopIterations: 1 },
      reasonCodes: ["runtime_start_completed"],
    });
    const result = await handle.result;
    expect(result.durationMs).toBe(1234);
  });
});
