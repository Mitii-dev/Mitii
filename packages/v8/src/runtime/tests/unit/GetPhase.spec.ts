import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import {
  getPhase,
  serializePlanExecutionPack,
} from "../../helpers/campaign";

function multiPhasePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Migrate packages/cases",
    assumptions: ["Keep IDs"],
    openQuestions: [],
    contextReviewed: [],
    constraints: ["Incremental"],
    dimensions: {
      scope: "multi_package",
      risk: "high",
      clarity: "clear",
      complexity: "complex",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Move ownership",
        steps: [
          {
            id: "change-1",
            intent: "Relocate entry",
            targetRefs: ["packages/cases/src/index.ts"],
            actionSummary: "Move entrypoint",
            expectedOutcome: "Entrypoint resolves",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: ["Entry moves"],
        capabilities: {
          skillIds: ["planning-and-task-breakdown"],
          mcpIds: [],
          helpers: ["pnpm --filter @mitii/cases build"],
        },
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps: [
          {
            id: "verify-1",
            intent: "Run tests",
            targetRefs: ["packages/cases"],
            actionSummary: "pnpm --filter @mitii/cases test",
            expectedOutcome: "Tests pass",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-change"],
        successCriteria: ["Green"],
        capabilities: {
          skillIds: [],
          mcpIds: ["filesystem"],
          helpers: [],
        },
      },
      {
        id: "phase-later",
        name: "Later cleanup",
        purpose: "Delete legacy",
        steps: [
          {
            id: "later-1",
            intent: "Remove old paths",
            targetRefs: ["packages/cases/legacy.ts"],
            actionSummary: "Delete legacy file with many secret details",
            expectedOutcome: "Legacy gone",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-verify"],
        successCriteria: [],
      },
    ],
    risks: [
      {
        id: "r1",
        summary: "Import paths break",
        severity: "medium",
        mitigation: "Update consumers",
      },
    ],
    alternatives: [],
    verification: {
      checks: ["unit"],
      manualQa: [],
      commands: ["pnpm --filter @mitii/cases test"],
    },
    rollback: "Revert move",
    approvalRequired: true,
    processHintsApplied: [],
    capabilities: {
      skillIds: ["medium-planning"],
      mcpIds: ["filesystem"],
      helpers: ["pnpm case:validate"],
    },
  };
}

describe("getPhase", () => {
  it("returns phase 1 pack with empty previous and filtered capabilities", () => {
    const plan = multiPhasePlan();
    const pack = getPhase({ plan, n: 1 });
    expect(pack).toBeDefined();
    expect(pack!.phaseId).toBe("phase-change");
    expect(pack!.phaseIndex).toBe(1);
    expect(pack!.previousContext.completedPhaseIds).toEqual([]);
    expect(pack!.skillIds).toEqual([
      "medium-planning",
      "planning-and-task-breakdown",
    ]);
    expect(pack!.mcpIds).toEqual(["filesystem"]);
    expect(pack!.helpers).toContain("pnpm --filter @mitii/cases build");
    expect(pack!.phase.steps[0]?.targetRefs).toContain(
      "packages/cases/src/index.ts",
    );
    expect(pack!.fullPhaseIndex.map((entry) => entry.status)).toEqual([
      "active",
      "pending",
      "pending",
    ]);
  });

  it("includes previousContext outcomes when building phase 2", () => {
    const plan = multiPhasePlan();
    const pack = getPhase({
      plan,
      n: 2,
      campaign: {
        schemaVersion: 1,
        objective: plan.objective.slice(0, 500),
        activePhaseId: "phase-verify",
        activePhaseName: "Verify",
        completedPhaseIds: ["phase-change"],
        deskOpen: true,
      },
    });
    expect(pack?.phaseId).toBe("phase-verify");
    expect(pack?.previousContext.completedPhaseIds).toContain("phase-change");
    expect(pack?.previousContext.keyOutcomes.some((note) =>
      note.includes("Entrypoint resolves"),
    )).toBe(true);
    expect(pack?.mcpIds).toContain("filesystem");
  });

  it("serializes active phase body without later phase step dumps", () => {
    const plan = multiPhasePlan();
    const pack = getPhase({ plan, n: 1 })!;
    const text = serializePlanExecutionPack(pack);
    expect(text).toContain("Relocate entry");
    expect(text).toContain("packages/cases/src/index.ts");
    expect(text).toContain("Later cleanup");
    expect(text).not.toContain("legacy.ts");
    expect(text).not.toContain("secret details");
  });
});
