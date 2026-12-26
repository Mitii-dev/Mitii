import { describe, expect, it } from "vitest";

import { StoreManager } from "../../../helpers/store";
import { promoteToInternalPlan } from "../../../helpers/reliability/PromoteToInternalPlan";
import { initialTaskSize } from "../../../helpers/reliability/RunReliability";

describe("promoteToInternalPlan", () => {
  it("rejects a second fast-path promotion", async () => {
    const store = StoreManager.create("run_promote");
    store.setSlice("taskSize", initialTaskSize({ taskBand: "small", officerSetBand: true }));
    store.setSlice("promotionCount", 1);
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
      { store, input: { message: "fix" }, mode: "agent" },
      { band: "medium", source: "tripwire", reason: "again" },
    );
    expect(result.ok).toBe(false);
    expect(result.reasonCodes).toContain("promotion_fast_already_used");
  });

  it("preserves changed files across a rejected second promotion", async () => {
    const store = StoreManager.create("run_promote_keep");
    store.setSlice("taskSize", initialTaskSize({ taskBand: "small", officerSetBand: true }));
    store.setSlice("promotionCount", 1);
    store.setSlice("changedFiles", ["src/a.ts"]);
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
    await promoteToInternalPlan(
      { store, input: { message: "fix" }, mode: "agent" },
      { band: "medium", source: "agent", reason: "again" },
    );
    expect(store.getSlice("changedFiles")).toEqual(["src/a.ts"]);
  });

  it("keeps an approved plan and does not rediscover", async () => {
    const store = StoreManager.create("run_promote_keep_plan");
    store.setSlice(
      "taskSize",
      initialTaskSize({ taskBand: "small", officerSetBand: true }),
    );
    store.setSlice("promotionCount", 0);
    store.setSlice("changedFiles", ["a.ts", "b.ts", "c.ts", "d.ts"]);
    const plan = {
      schemaVersion: 1 as const,
      objective: "Centralize run profiles",
      assumptions: [],
      openQuestions: [],
      contextReviewed: [],
      constraints: [],
      dimensions: {
        scope: "multi_file",
        risk: "medium",
        clarity: "clear",
        complexity: "moderate",
        changeImpact: ["code"],
      },
      phases: [
        {
          id: "phase-change",
          name: "Change",
          purpose: "Move profiles into config",
          dependencies: [],
          successCriteria: [],
          steps: [
            {
              id: "step-change-1",
              intent: "Add runProfiles.ts",
              actionSummary: "Write shared profile definitions",
              targetRefs: ["test/shared/config/runProfiles.ts"],
              expectedOutcome: "Profiles live in config",
              riskLevel: "medium" as const,
            },
          ],
        },
      ],
      risks: [],
      alternatives: [],
      verification: { checks: [], manualQa: [], commands: [] },
      approvalRequired: true,
      processHintsApplied: [],
    };
    store.setSlice("planArtifact", plan);
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "agent",
      purpose: "execution",
      title: "Fast path",
      items: [
        { id: "fast_change", title: "Change", status: "active", settleOn: "writes" },
        { id: "fast_verify", title: "Verify", status: "pending", settleOn: "verify" },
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
      { store, input: { message: "Build the approved plan" }, mode: "agent" },
      { band: "medium", source: "tripwire", reason: "tripwire_files_edited" },
    );

    expect(result.ok).toBe(true);
    expect(result.reasonCodes).toContain("promotion_kept_approved_plan");
    expect(store.getSlice<{ objective?: string }>("planArtifact")?.objective).toBe(
      "Centralize run profiles",
    );
    expect(store.getSlice<{ band?: string }>("taskSize")?.band).toBe("medium");
    expect(
      store
        .getSlice<{ items?: Array<{ id: string }> }>("taskList")
        ?.items?.some((item) => item.id === "fast_change"),
    ).toBe(false);
  });
});
