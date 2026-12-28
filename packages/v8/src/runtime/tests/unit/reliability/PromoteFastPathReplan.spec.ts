import { describe, expect, it, vi } from "vitest";

import { StoreManager } from "../../../helpers/store";
import { initialTaskSize } from "../../../helpers/reliability/RunReliability";
import type { StepContext } from "../../../flow/steps/StepContext";

const draftedPlan = {
  schemaVersion: 1 as const,
  objective: "Add login with fetch",
  assumptions: [],
  openQuestions: [],
  contextReviewed: [],
  constraints: [],
  dimensions: { scope: "multi_file", risk: "medium", clarity: "clear", complexity: "moderate", changeImpact: ["code"] },
  phases: [
    {
      id: "phase-change",
      name: "Change",
      purpose: "Wire the auth provider",
      dependencies: [],
      successCriteria: [],
      steps: [
        {
          id: "step-change-1",
          intent: "Wrap the app in AuthProvider",
          actionSummary: "Render routes inside the provider",
          targetRefs: ["src/App.jsx"],
          expectedOutcome: "Protected routes redirect to login",
          riskLevel: "medium" as const,
        },
      ],
    },
  ],
  risks: [],
  alternatives: [],
  verification: { checks: [], manualQa: [], commands: [] },
  approvalRequired: false,
  processHintsApplied: [],
};

vi.mock("../../../flow/steps/7-PlanPipeline", () => ({
  planPipeline: async (ctx: StepContext) => {
    ctx.store.setSlice("planArtifact", draftedPlan);
    return { ran: true, reasonCodes: ["plan_pipeline_test_draft"] };
  },
}));
vi.mock("../../../flow/steps/8-GatesAfterPlan", () => ({
  gatesAfterPlan: async () => undefined,
}));

const { promoteToInternalPlan } = await import("../../../helpers/reliability/PromoteToInternalPlan");

describe("promoting a fast-path run to a freshly drafted plan", () => {
  it("replaces the fast-path desk with the drafted plan's phases", async () => {
    const store = StoreManager.create("run_promote_fresh_plan");
    store.setSlice("taskSize", initialTaskSize({ taskBand: "medium", officerSetBand: true }));
    store.setSlice("promotionCount", 0);
    store.setSlice("changedFiles", ["src/auth.jsx", "src/pages/LoginPage.jsx"]);
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "agent",
      purpose: "execution",
      title: "Fast path",
      items: [
        { id: "fast_change", title: "Change", status: "done", settleOn: "writes" },
        { id: "fast_verify", title: "Verify", status: "active", settleOn: "verify", doneWhen: "run the declared test command" },
      ],
    });
    store.setSlice("decision", {
      plateId: "execute_fast_path",
      route: "execute",
      grantProfile: "agent_execute",
      planningDepth: "none",
      planGate: "none",
      runDisposition: "continue",
      routeBody: { reasonCodes: [] },
      pathScopes: ["."],
      toolGrant: {},
      verification: { required: true, minimumEvidence: [], allowUnavailable: true },
      repositoryContextRequired: true,
      rationale: "test",
      reasonCodes: [],
    });

    const result = await promoteToInternalPlan(
      { store, input: { message: "Add login" }, mode: "agent" },
      { band: "large", source: "tripwire", reason: "tripwire_files_edited" },
    );

    expect(result.ok).toBe(true);
    const items = store.getSlice<{ items?: Array<{ id: string; sourceRef?: string; status: string }> }>("taskList")?.items ?? [];
    expect(items.some((item) => item.id.startsWith("fast_"))).toBe(false);
    expect(items.find((item) => item.sourceRef === "step-change-1")?.status).toBe("active");
  });
});
