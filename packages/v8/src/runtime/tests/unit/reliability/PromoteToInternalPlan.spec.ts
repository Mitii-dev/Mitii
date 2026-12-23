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
});
