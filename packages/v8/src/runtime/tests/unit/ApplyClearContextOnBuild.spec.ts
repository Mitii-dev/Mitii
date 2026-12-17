import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../modules/planning";
import { applyClearContextOnBuild } from "../../helpers/plan-build/ApplyClearContextOnBuild";

describe("applyClearContextOnBuild", () => {
  it("keeps plan twin and strips dig / transcript slices", () => {
    const result = applyClearContextOnBuild({
      slices: {
        planArtifact: {
          schemaVersion: PLANNING_SCHEMA_VERSION,
          objective: "Migrate",
          phases: [],
        },
        campaignState: { activePhaseId: "phase-change" },
        taskList: { items: [] },
        discoveryBrief: { objective: "dig" },
        toolJournal: [{ id: "t1" }],
        conversation: [{ role: "user", content: "huge dig" }],
        situationPack: { requestText: "dig" },
      },
    });
    expect(result.reasonCodes).toContain("plan_build_clear_context");
    expect(result.slices.planArtifact).toBeTruthy();
    expect(result.slices.campaignState).toBeTruthy();
    expect(result.slices.taskList).toBeTruthy();
    expect(result.slices.discoveryBrief).toBeUndefined();
    expect(result.slices.toolJournal).toBeUndefined();
    expect(result.slices.conversation).toBeUndefined();
    expect(result.slices.situationPack).toBeUndefined();
  });
});
