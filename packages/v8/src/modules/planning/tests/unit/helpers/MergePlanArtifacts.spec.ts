import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../contracts";
import { mergePlanArtifacts } from "../../../helpers/MergePlanArtifacts";

function plan(partial: {
  objective: string;
  changeIntent: string;
  changeTargets?: string[];
  verifyIntent?: string;
}): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: partial.objective,
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "medium",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Implement",
        steps: [
          {
            id: "step-1",
            intent: partial.changeIntent,
            targetRefs: partial.changeTargets ?? ["notes/index.ts"],
            actionSummary: partial.changeIntent,
            expectedOutcome: "Done",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Check",
        steps: [
          {
            id: "step-v1",
            intent: partial.verifyIntent ?? "Run focused tests",
            targetRefs: ["notes/"],
            actionSummary: "Verify the notes flow",
            expectedOutcome: "Tests pass",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-change"],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

describe("mergePlanArtifacts", () => {
  it("merges prior plan + new user message into combined steps", () => {
    const prior = plan({
      objective: "Add notes create/list",
      changeIntent: "Add notes create endpoint",
      changeTargets: ["notes/create.ts"],
    });
    const next = plan({
      objective: "Also add edit + delete",
      changeIntent: "Add notes edit and delete",
      changeTargets: ["notes/edit.ts"],
      verifyIntent: "Cover edit/delete in tests",
    });

    const merged = mergePlanArtifacts({
      prior,
      next,
      query: "also add edit and delete for notes",
    });

    const change = merged.phases.find((p) => p.name === "Change");
    expect(change?.steps.map((s) => s.intent)).toEqual([
      "Add notes create endpoint",
      "Add notes edit and delete",
    ]);
    const verify = merged.phases.find((p) => p.name === "Verify");
    expect(verify?.steps.map((s) => s.intent)).toContain(
      "Cover edit/delete in tests",
    );
    expect(merged.processHintsApplied).toContain("plan_merged_from_prior");
    expect(merged.objective.toLowerCase()).toMatch(/edit|also/);
  });

  it("does not duplicate identical steps", () => {
    const prior = plan({
      objective: "Add notes create",
      changeIntent: "Add notes create endpoint",
      changeTargets: ["notes/create.ts"],
    });
    const next = plan({
      objective: "Add notes create",
      changeIntent: "Add notes create endpoint",
      changeTargets: ["notes/create.ts"],
    });
    const merged = mergePlanArtifacts({ prior, next });
    const change = merged.phases.find((p) => p.name === "Change");
    expect(change?.steps).toHaveLength(1);
  });
});
