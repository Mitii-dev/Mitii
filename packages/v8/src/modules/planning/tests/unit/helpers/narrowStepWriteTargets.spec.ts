import { describe, expect, it } from "vitest";

import type { PlanArtifact } from "../../../contracts";
import { narrowStepWriteTargets } from "../../../helpers/narrowStepWriteTargets";
import type { PlanningWriteTargetPort } from "../../../ports/PlanningWriteTargetPort";
import { PLANNING_SCHEMA_VERSION } from "../../../constants";

function planWith(step: {
  targetRefs: string[];
  write?: string[];
}): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Canonicalize layout",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "low",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-1",
        name: "Change",
        purpose: "Edit",
        steps: [
          {
            id: "phase-1-draft-1",
            intent: "Phase 1 — resolver",
            actionSummary: "Edit paths.js",
            expectedOutcome: "Resolver lands",
            riskLevel: "low",
            ...step,
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  } as PlanArtifact;
}

const port: PlanningWriteTargetPort = {
  async partitionWritable(paths) {
    return {
      writable: paths.filter((path) => !path.startsWith(".generated/")),
      generated: paths.filter((path) => path.startsWith(".generated/")),
    };
  },
};

describe("narrowStepWriteTargets", () => {
  it("drops generated output from write and keeps it as scope", async () => {
    const plan = planWith({
      targetRefs: ["src/paths.js", ".generated/catalog/catalog.json"],
      write: ["src/paths.js", ".generated/catalog/catalog.json"],
    });
    const result = await narrowStepWriteTargets({ plan, port });
    const step = result.plan.phases[0]!.steps[0]!;
    expect(step.write).toEqual(["src/paths.js"]);
    expect(step.targetRefs).toContain(".generated/catalog/catalog.json");
    expect(result.narrowedCount).toBe(1);
  });

  it("falls back to targetRefs when write is omitted", async () => {
    const plan = planWith({
      targetRefs: ["src/paths.js", ".generated/catalog/catalog.json"],
    });
    const result = await narrowStepWriteTargets({ plan, port });
    expect(result.plan.phases[0]!.steps[0]!.write).toEqual(["src/paths.js"]);
  });

  it("leaves the plan unchanged without a port or when the port throws", async () => {
    const plan = planWith({
      targetRefs: ["src/paths.js", ".generated/catalog/catalog.json"],
      write: ["src/paths.js", ".generated/catalog/catalog.json"],
    });
    expect((await narrowStepWriteTargets({ plan })).plan).toBe(plan);
    const failing: PlanningWriteTargetPort = {
      async partitionWritable() {
        throw new Error("boom");
      },
    };
    expect((await narrowStepWriteTargets({ plan, port: failing })).plan).toBe(
      plan,
    );
  });
});
