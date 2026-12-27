import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import { planArtifactSchema, type PlanArtifact, type PlanPhase, type PlanStep } from "../../../contracts";
import { PLAN_STEP_PATH_LIMITS } from "../../../rules";
import {
  splitOversizedWriteStep,
  splitOversizedWriteSteps,
} from "../../../helpers/splitOversizedWriteSteps";

const files = (count: number, prefix = "src/feature") =>
  Array.from({ length: count }, (_, index) => `${prefix}/file${index + 1}.ts`);

function step(overrides: Partial<PlanStep> = {}): PlanStep {
  return {
    id: "phase-1-draft-1",
    intent: "Tag every existing spec",
    actionSummary: "Add an areas header to each spec",
    targetRefs: [],
    expectedOutcome: "Every spec carries a header",
    riskLevel: "low",
    ...overrides,
  };
}

function phase(id: string, name: string, steps: PlanStep[], dependencies: string[] = []): PlanPhase {
  return { id, name, purpose: name, steps, dependencies, successCriteria: [`${name} done`] };
}

function plan(phases: PlanPhase[]): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Tag specs",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: { scope: "multi_file", risk: "low", clarity: "clear", complexity: "moderate", changeImpact: ["code"] },
    phases,
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

describe("splitOversizedWriteStep", () => {
  it("leaves a step at or under the write limit unchanged", () => {
    const original = step({ write: files(PLAN_STEP_PATH_LIMITS.write), targetRefs: files(PLAN_STEP_PATH_LIMITS.write) });
    expect(splitOversizedWriteStep(original)).toEqual([original]);
  });

  it("splits a 30-file write step into two parts covering all 30", () => {
    const write = files(30);
    const parts = splitOversizedWriteStep(step({ write, targetRefs: [...write, "src/feature/index.ts"] }));
    expect(parts).toHaveLength(2);
    expect(parts.flatMap((part) => part.write ?? [])).toEqual(write);
    expect(parts.map((part) => part.intent)).toEqual([
      "Tag every existing spec (part 1/2)",
      "Tag every existing spec (part 2/2)",
    ]);
    expect(parts.map((part) => part.id)).toEqual(["phase-1-draft-1-p1", "phase-1-draft-1-p2"]);
    for (const part of parts) {
      expect(part.write!.length).toBeLessThanOrEqual(PLAN_STEP_PATH_LIMITS.write);
      expect(part.targetRefs).toContain("src/feature/index.ts");
      expect(part.actionSummary).toContain(part.write![0]!);
    }
  });

  it("keeps the step's own check only on its last part", () => {
    const parts = splitOversizedWriteStep(
      step({ write: files(20), verification: "npm test -- --list", expectedExit: 0, expectOutput: "spec" }),
    );
    expect(parts[0]?.verification).toBeUndefined();
    expect(parts[0]?.expectedExit).toBeUndefined();
    expect(parts[1]).toMatchObject({ verification: "npm test -- --list", expectedExit: 0, expectOutput: "spec" });
  });

  it("splits a step without write by the targetRefs it would settle", () => {
    const parts = splitOversizedWriteStep(step({ targetRefs: files(20) }));
    expect(parts).toHaveLength(2);
    expect(parts.every((part) => part.write === undefined)).toBe(true);
    expect(parts.flatMap((part) => part.targetRefs)).toEqual(files(20));
  });

  it("keeps ids within the schema limit", () => {
    const parts = splitOversizedWriteStep(step({ id: "x".repeat(64), write: files(17) }));
    for (const part of parts) expect(part.id.length).toBeLessThanOrEqual(64);
    expect(new Set(parts.map((part) => part.id)).size).toBe(2);
  });
});

describe("splitOversizedWriteSteps", () => {
  it("returns the same plan when nothing exceeds the limit", () => {
    const input = plan([phase("phase-1", "Change", [step({ write: files(3) })])]);
    expect(splitOversizedWriteSteps(input)).toBe(input);
  });

  it("never splits Verify phases", () => {
    const verify = phase("phase-verify", "Verify", [step({ id: "v1", targetRefs: files(20) })]);
    const input = plan([phase("phase-1", "Change", [step({ write: files(2) })]), verify]);
    expect(splitOversizedWriteSteps(input).phases[1]).toBe(verify);
  });

  it("moves overflow into a continued phase and repoints later dependencies", () => {
    const many = Array.from({ length: 10 }, (_, index) =>
      step({ id: `s${index + 1}`, write: files(20, `src/area${index + 1}`) }),
    );
    const input = plan([
      phase("phase-1", "Tag specs", many),
      phase("phase-verify", "Verify", [step({ id: "v1", write: [], targetRefs: ["package.json"] })], ["phase-1"]),
    ]);
    const output = splitOversizedWriteSteps(input, { overflowPhases: true, stepsPerPhase: 16 });

    expect(output.phases.map((item) => item.name)).toEqual(["Tag specs", "Tag specs (continued)", "Verify"]);
    expect(output.phases[0]?.steps).toHaveLength(16);
    expect(output.phases[1]?.steps).toHaveLength(4);
    expect(output.phases[1]?.dependencies).toEqual(["phase-1"]);
    expect(output.phases[0]?.successCriteria).toEqual([]);
    expect(output.phases[1]?.successCriteria).toEqual(["Tag specs done"]);
    expect(output.phases[2]?.dependencies).toEqual([output.phases[1]!.id]);

    const allWrites = output.phases.flatMap((item) => item.steps.flatMap((s) => s.write ?? []));
    for (const original of many) {
      for (const path of original.write!) expect(allWrites).toContain(path);
    }
    expect(planArtifactSchema.safeParse(output).success).toBe(true);
  });

  it("keeps the phase list when overflow is off", () => {
    const many = Array.from({ length: 10 }, (_, index) =>
      step({ id: `s${index + 1}`, write: files(20, `src/area${index + 1}`) }),
    );
    const output = splitOversizedWriteSteps(plan([phase("phase-1", "Change", many)]));
    expect(output.phases).toHaveLength(1);
    expect(output.phases[0]?.steps).toHaveLength(20);
  });
});
