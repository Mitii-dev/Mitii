import { describe, expect, it } from "vitest";

import { runThroughPlanPipeline } from "../../flow/RunThroughPlanPipeline";
import { planPipeline } from "../../flow/steps/7-PlanPipeline";
import { shouldRunPlanPipeline } from "../../helpers/plan";
import { rejectHollowPlan } from "../../helpers/plan";
import { StoreManager } from "../../helpers/store";

describe("shouldRunPlanPipeline (§6.1)", () => {
  it("runs for plan route and execute+visible/internal only", () => {
    expect(
      shouldRunPlanPipeline({ route: "plan", planningDepth: "visible" }),
    ).toBe(true);
    expect(
      shouldRunPlanPipeline({ route: "execute", planningDepth: "visible" }),
    ).toBe(true);
    expect(
      shouldRunPlanPipeline({ route: "execute", planningDepth: "internal" }),
    ).toBe(true);
    expect(
      shouldRunPlanPipeline({ route: "execute", planningDepth: "none" }),
    ).toBe(false);
    expect(
      shouldRunPlanPipeline({ route: "diagnose", planningDepth: "visible" }),
    ).toBe(false);
    expect(
      shouldRunPlanPipeline({ route: "answer", planningDepth: "none" }),
    ).toBe(false);
  });
});

describe("rejectHollowPlan", () => {
  it("rejects empty and generic three-phase skeletons", () => {
    expect(rejectHollowPlan({ phases: [] }).ok).toBe(false);
    expect(
      rejectHollowPlan({
        phases: [
          { name: "Investigate", steps: [{}] },
          { name: "Implement", steps: [{}] },
          { name: "Test", steps: [{}] },
        ],
      }).ok,
    ).toBe(false);
    expect(
      rejectHollowPlan({
        phases: [
          {
            name: "Modify auth login",
            steps: [{}, {}, {}, {}],
          },
        ],
      }).ok,
    ).toBe(true);
  });
});

describe("runThroughPlanPipeline", () => {
  it("clarifies a hollow internal plan instead of executing it", async () => {
    const result = await runThroughPlanPipeline({
      start: { message: "fix it" },
      mode: "agent",
      runId: "p3-clarify",
    });
    expect(result.decision.planningDepth).toBe("internal");
    expect(result.planPipeline.hollowCheck?.ok).toBe(false);
    expect(result.planGate?.status).toBe("suspended");
    expect(result.planGate?.kind).toBe("clarification_required");
    expect(result.planGate?.kind).not.toBe("plan_approval_required");
  });

  it("pins monotonic discovery envelope on plan mode", async () => {
    const compact = await runThroughPlanPipeline({
      start: {
        message: "plan a refactor of packages/v8/src/runtime helpers",
        contextWindowTokens: 40_000,
      },
      mode: "plan",
      runId: "p3-compact",
    });
    const wide = await runThroughPlanPipeline({
      start: {
        message: "plan a refactor of packages/v8/src/runtime helpers",
        contextWindowTokens: 150_000,
      },
      mode: "plan",
      runId: "p3-wide",
    });
    expect(compact.planPipeline.ran).toBe(true);
    expect(wide.planPipeline.ran).toBe(true);
    expect(wide.planPipeline.discoveryBudget!.maxFileReads).toBeGreaterThanOrEqual(
      compact.planPipeline.discoveryBudget!.maxFileReads,
    );
    expect(wide.planPipeline.discoveryBudget!.maxModelTurns).toBeGreaterThanOrEqual(
      compact.planPipeline.discoveryBudget!.maxModelTurns,
    );
  });
});

describe("planPipeline continue reuse", () => {
  it("keeps a sealed plan on continue instead of redrafting", async () => {
    const store = StoreManager.create("reuse-plan");
    store.setSlice("decision", {
      route: "execute",
      planningDepth: "internal",
      planGate: "none",
    });
    const artifact = {
      objective: "Unstage files",
      phases: [
        {
          name: "Change",
          steps: [{ id: "s1", intent: "git reset", targetRefs: ["src/a.js"] }],
        },
      ],
    };
    store.setSlice("planArtifact", artifact);

    const sketch = await planPipeline({
      store,
      input: { message: "continue", turnKind: "continue" },
      mode: "agent",
    });

    expect(sketch.ran).toBe(false);
    expect(sketch.reasonCodes).toContain("plan_pipeline_reused_sealed_plan");
    expect(store.getSlice("planArtifact")).toEqual(artifact);
  });
});
