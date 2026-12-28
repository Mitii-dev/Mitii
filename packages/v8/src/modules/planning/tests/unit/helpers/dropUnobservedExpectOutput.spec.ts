import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import type { PlanArtifact, PlanStep, PlanningParsedInput } from "../../../contracts";
import { dropUnobservedExpectOutput } from "../../../helpers/dropUnobservedExpectOutput";
import { validatePlan } from "../../../helpers/ValidatePlan";

function input(overrides: Partial<PlanningParsedInput> = {}): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Fix the failing smoke tests",
    mode: "agent",
    route: "execute",
    planningDepth: "internal",
    explorationDepth: "auto",
    evidence: {
      primaryIntent: "bugfix",
      secondaryIntents: [],
      scope: "package",
      complexity: "moderate",
      risk: "low",
      clarity: "clear",
      targets: [],
      constraints: [],
      requestedOutcomes: [],
      recommendsPlanning: true,
      recommendsVerification: true,
      changeImpact: ["code"],
    },
    budgetTokens: 1_200,
    ...overrides,
  } as PlanningParsedInput;
}

const verifyTest: PlanStep = {
  id: "verify-test",
  intent: "Run the tests",
  targetRefs: ["package.json"],
  actionSummary: "Run npm run test",
  expectedOutcome: "All tests pass with # fail 0",
  verification: "npm run test",
  expectOutput: "# fail 0",
  riskLevel: "low",
};

function plan(verify: PlanStep = verifyTest, changeSummary = "Fix the money helper"): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Fix the failing smoke tests",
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
        purpose: "Fix",
        steps: [
          {
            id: "change-1",
            intent: "Fix money",
            targetRefs: ["src/money.js"],
            write: ["src/money.js"],
            actionSummary: changeSummary,
            expectedOutcome: "Money formats",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps: [verify],
        dependencies: ["phase-1"],
        successCriteria: [],
      },
    ],
    verification: { checks: [], manualQa: [], commands: ["npm run test"] },
    risks: [],
    alternatives: [],
    approvalRequired: false,
  } as unknown as PlanArtifact;
}

const verifyStep = (result: PlanArtifact) => result.phases[1]!.steps[0]!;

describe("dropUnobservedExpectOutput", () => {
  it("drops a reporter line no run showed and keeps the exit code (the 01:52 shape)", () => {
    const observed = input({
      observedCommandOutputs: [
        { command: 'argv="npm run test"', output: "ℹ tests 4\nℹ pass 4\nℹ fail 0", exitCode: 0 },
      ],
    });
    const result = dropUnobservedExpectOutput(plan(), observed);
    expect(result.dropped).toEqual(["npm run test"]);
    expect(verifyStep(result.plan).expectOutput).toBeUndefined();
    expect(verifyStep(result.plan).verification).toBe("npm run test");
    expect(verifyStep(result.plan).expectedExit).toBeUndefined();
  });

  it("keeps an expectation seen in recorded output, ignoring case and spacing", () => {
    const observed = input({
      observedCommandOutputs: [{ command: "npm run test", output: "TAP version 13\n#   FAIL 0\n" }],
    });
    const result = dropUnobservedExpectOutput(plan(), observed);
    expect(result.dropped).toEqual([]);
    expect(verifyStep(result.plan).expectOutput).toBe("# fail 0");
  });

  it("keeps an expectation a Change step writes", () => {
    const step = { ...verifyTest, verification: "node bin/cli.js --list", expectOutput: "Run Summary" };
    const result = dropUnobservedExpectOutput(
      plan(step, 'Print "Run Summary" before the profile exits'),
      input(),
    );
    expect(verifyStep(result.plan).expectOutput).toBe("Run Summary");
  });

  it("does not count the Verify step's own expected outcome as grounding", () => {
    const result = dropUnobservedExpectOutput(plan(), input());
    expect(verifyStep(result.plan).expectOutput).toBeUndefined();
  });

  it("keeps an expectation the user stated in the ask", () => {
    const result = dropUnobservedExpectOutput(
      plan(),
      input({ query: "Make npm run test print '# fail 0' again" }),
    );
    expect(verifyStep(result.plan).expectOutput).toBe("# fail 0");
  });

  it("keeps an expectation seen in discovery file excerpts", () => {
    const result = dropUnobservedExpectOutput(
      plan({ ...verifyTest, expectOutput: "server ready" }),
      input({
        discoveryBrief: {
          schemaVersion: PLANNING_SCHEMA_VERSION,
          objective: "x",
          filesRead: [{ path: "src/server.js", reason: "read", excerpt: "console.log('Server ready')" }],
          targets: [],
          proposedChangeSurfaces: [],
          discoveredConstraints: [],
          verificationHints: [],
          openQuestions: [],
          confidence: "medium",
        },
      }),
    );
    expect(verifyStep(result.plan).expectOutput).toBe("server ready");
  });

  it("is idempotent and returns the same plan when nothing drops", () => {
    const once = dropUnobservedExpectOutput(plan(), input());
    const twice = dropUnobservedExpectOutput(once.plan, input());
    expect(twice.dropped).toEqual([]);
    expect(twice.plan).toBe(once.plan);
  });

  it("validatePlan records the reason code and a warning", () => {
    const result = validatePlan({ plan: plan(), input: input() });
    expect(result.reasonCodes).toContain("plan_verify_expect_output_unobserved_dropped");
    expect(result.warnings.join("\n")).toContain("npm run test");
    const verify = result.plan.phases.find((phase) => phase.id === "phase-verify");
    expect(verify?.steps.every((step) => step.expectOutput === undefined)).toBe(true);
  });
});
