import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../constants";
import { coerceDiscoveredPlanDraft } from "../../adapters/llm/coerceDiscoveredPlanDraft";
import { applyDiscoveredPlanDraft } from "../../helpers/ApplyDiscoveredPlanDraft";
import { sanitizePlanStepPaths } from "../../helpers/sanitizePlanStepPaths";
import { stripCappedDiscoveryWrites } from "../../helpers/stripCappedDiscoveryWrites";
import {
  planArtifactSchema,
  type DiscoveredPlanDraft,
  type PlanArtifact,
  type PlanningParsedInput,
} from "../../contracts";
import { PLAN_STEP_PATH_LIMITS } from "../../rules";

const specs = (count: number) =>
  Array.from({ length: count }, (_, index) => `test/specs/area${index + 1}.spec.ts`);

function skeleton(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Tag specs with areas",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: { scope: "multi_file", risk: "low", clarity: "clear", complexity: "moderate", changeImpact: ["code"] },
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Apply changes",
        dependencies: [],
        successCriteria: [],
        steps: [
          {
            id: "step-change-surface-1",
            intent: "Change test/specs/area1.spec.ts",
            actionSummary: "edit",
            targetRefs: ["test/specs/area1.spec.ts"],
            expectedOutcome: "edited",
            riskLevel: "low",
          },
        ],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove it",
        dependencies: ["phase-change"],
        successCriteria: [],
        steps: [
          {
            id: "step-verify",
            intent: "Run tests",
            actionSummary: "npm test",
            targetRefs: ["package.json"],
            expectedOutcome: "tests pass",
            riskLevel: "low",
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
}

function input(): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Tag the current specs with an areas header so profiles can select them.",
    mode: "agent",
    route: "plan",
    planningDepth: "visible",
    evidence: {
      primaryIntent: "feature",
      secondaryIntents: [],
      interactionIntent: "act",
      scope: "multi_file",
      complexity: "moderate",
      risk: "low",
      clarity: "clear",
      targets: [],
      constraints: [],
      requestedOutcomes: ["Specs are tagged"],
      recommendsPlanning: true,
      recommendsVerification: true,
      changeImpact: ["code"],
      taskSize: "medium",
    },
    discoveryBrief: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Tag the current specs with an areas header.",
      filesRead: [
        { path: "test/specs/area1.spec.ts", reason: "sample spec layout" },
        { path: "package.json", reason: "scripts" },
      ],
      targets: [],
      proposedChangeSurfaces: [],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "high",
    },
  } as PlanningParsedInput;
}

function draft(write: string[]): DiscoveredPlanDraft {
  return {
    steps: [
      {
        phaseHint: "change",
        intent: "Phase 1 — Tag existing specs",
        actionSummary: "Add an `// @areas:` header to every observed spec",
        targetRefs: [...write],
        write: [...write],
        expectedOutcome: "Every observed spec carries an areas header",
      },
      {
        phaseHint: "verify",
        intent: "List specs",
        actionSummary: "Run `npm test -- --list`",
        targetRefs: ["package.json"],
        expectedOutcome: "All specs listed",
      },
    ],
  };
}

function writesOf(plan: PlanArtifact): string[] {
  return plan.phases.flatMap((phase) => phase.steps.flatMap((step) => step.write ?? []));
}

describe("draft write paths survive plan materialization", () => {
  it("regression: all 19 spec files stay on write (was cut to the first 8)", () => {
    const plan = applyDiscoveredPlanDraft({ skeleton: skeleton(), draft: draft(specs(19)), input: input() });
    const writes = writesOf(plan);
    for (const path of specs(19)) expect(writes).toContain(path);
    for (const phase of plan.phases) {
      for (const step of phase.steps) {
        expect((step.write ?? []).length).toBeLessThanOrEqual(PLAN_STEP_PATH_LIMITS.write);
      }
    }
    expect(planArtifactSchema.safeParse(plan).success).toBe(true);
  });

  it("splits a 40-file step into parts within one phase", () => {
    const plan = applyDiscoveredPlanDraft({ skeleton: skeleton(), draft: draft(specs(40)), input: input() });
    const change = plan.phases.filter((phase) => !/^verify/i.test(phase.name));
    const parts = change.flatMap((phase) => phase.steps).filter((step) => /\(part \d\/3\)$/.test(step.intent));
    expect(parts).toHaveLength(3);
    expect(new Set(writesOf(plan))).toEqual(new Set(specs(40)));
    expect(planArtifactSchema.safeParse(plan).success).toBe(true);
  });

  it("keeps a draft path that carries an in-file locator as the file itself", () => {
    const plan = applyDiscoveredPlanDraft({
      skeleton: skeleton(),
      draft: draft(["package.json#scripts", "test/specs/area1.spec.ts:12"]),
      input: input(),
    });
    const writes = writesOf(plan);
    expect(writes).toContain("package.json");
    expect(writes).toContain("test/specs/area1.spec.ts");
    expect(writes.some((path) => /[#:]/.test(path))).toBe(false);
  });

  it("coercion keeps every draft write path", () => {
    const coerced = coerceDiscoveredPlanDraft({
      steps: [
        {
          kind: "change",
          title: "Tag specs",
          detail: "Add headers",
          targetRefs: specs(19),
          write: specs(19),
          outcome: "Tagged",
        },
      ],
    });
    expect(coerced?.steps[0]?.write).toEqual(specs(19));
    expect(coerced?.steps[0]?.targetRefs).toEqual(specs(19));
  });

  it("sanitize and capped-discovery stripping keep every write path", () => {
    const step = {
      id: "s1",
      intent: "Tag specs",
      actionSummary: "Add headers",
      targetRefs: specs(19),
      write: specs(19),
      expectedOutcome: "Tagged",
      riskLevel: "low" as const,
    };
    const sanitized = sanitizePlanStepPaths({ step, constraints: [], changeLike: true, verifyPhase: false });
    expect(sanitized?.write).toEqual(specs(19));
    expect(sanitized?.targetRefs.length).toBeLessThanOrEqual(PLAN_STEP_PATH_LIMITS.targetRefs);

    const stripped = stripCappedDiscoveryWrites({
      step: { ...step, write: [...specs(19), "test/notes.md"] },
      filesRead: [{ path: "test/notes.md", reason: "discovery_root_glob" }],
      query: "Tag the current specs",
      changeLike: true,
    });
    expect(stripped?.write).toEqual(specs(19));
  });
});
