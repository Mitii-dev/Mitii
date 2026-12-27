import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import type { PlanArtifact, PlanningParsedInput } from "../../../contracts";
import { dropUnsoundPlanVerification } from "../../../helpers/dropUnsoundPlanVerification";

function input(
  overrides: Partial<PlanningParsedInput> = {},
): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Add suite ops helpers",
    mode: "plan",
    route: "plan",
    planningDepth: "visible",
    explorationDepth: "auto",
    evidence: {
      primaryIntent: "feature",
      secondaryIntents: [],
      scope: "package",
      complexity: "complex",
      risk: "medium",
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

function plan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add suite ops helpers",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "medium",
      clarity: "clear",
      complexity: "complex",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Implement",
        steps: [
          {
            id: "change-1",
            intent: "Add helper",
            targetRefs: ["scripts/runProfile.ts"],
            write: ["scripts/runProfile.ts"],
            actionSummary: "Edit runner",
            expectedOutcome: "Helper lands",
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
        steps: [
          {
            id: "verify-unit",
            intent: "Run unit tests",
            targetRefs: ["package.json"],
            actionSummary: "Run unit tests",
            expectedOutcome: "Tests pass",
            verification: "npm test",
            riskLevel: "low",
          },
          {
            id: "verify-tsc",
            intent: "Typecheck",
            targetRefs: ["tsconfig.json"],
            actionSummary: "Typecheck",
            expectedOutcome: "Clean",
            verification: "npx tsc --noEmit",
            expectedExit: 0,
            riskLevel: "low",
          },
          {
            id: "verify-rerun",
            intent: "Confirm no leftover failures",
            targetRefs: ["package.json"],
            actionSummary: "Dry-run failed tests",
            expectedOutcome: "No failure list",
            verification: "npm run test:rerun-failed -- --dry-run",
            expectedExit: 1,
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: {
      checks: [],
      manualQa: [],
      commands: [
        "npm test",
        "npx tsc --noEmit",
        "npm run test:rerun-failed -- --dry-run",
      ],
    },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

describe("dropUnsoundPlanVerification", () => {
  it("drops a package-wide typecheck that already fails on untouched files", () => {
    const next = dropUnsoundPlanVerification(
      plan(),
      input({
        buildEvidence: {
          phase: "before",
          summary: "1 error(s); failed checks: typecheck",
          failedChecks: ["typecheck"],
          diagnostics: [
            {
              path: "test/Desktop/pages/NavigationPage.ts",
              severity: "error",
              message: "TS2415",
              startLine: 10,
              source: "tsc",
              code: "TS2415",
            },
          ],
        },
      }),
    );
    expect(next.verification.commands).not.toContain("npx tsc --noEmit");
    expect(
      next.phases[1]?.steps.find((step) => step.id === "verify-tsc")
        ?.verification,
    ).toBeUndefined();
  });

  it("drops a missing-report verify that sits after a test command that writes the report", () => {
    const next = dropUnsoundPlanVerification(
      plan(),
      input({
        discoveryBrief: {
          schemaVersion: PLANNING_SCHEMA_VERSION,
          objective: "Add suite ops helpers",
          filesRead: [
            {
              path: "scripts/runUnit.ts",
              reason: "discovery_tool_read",
              excerpt:
                'writeFile("reports/run-summaries/last-failures.json", json)',
            },
          ],
          listings: [
            {
              path: "reports/run-summaries",
              entries: ["last-failures.json"],
            },
          ],
          targets: [],
          proposedChangeSurfaces: [],
          discoveredConstraints: [],
          verificationHints: [],
          openQuestions: [],
          confidence: "medium",
        },
      }),
    );
    expect(next.verification.commands).toContain("npm test");
    expect(next.verification.commands).not.toContain(
      "npm run test:rerun-failed -- --dry-run",
    );
    expect(
      next.phases[1]?.steps.find((step) => step.id === "verify-rerun")
        ?.verification,
    ).toBeUndefined();
  });

  it("drops a bare npm run listing from the verify matrix", () => {
    const base = plan();
    const next = dropUnsoundPlanVerification(
      {
        ...base,
        verification: {
          ...base.verification,
          commands: [...base.verification.commands, "npm run"],
        },
        phases: base.phases.map((phase) =>
          phase.id === "phase-verify"
            ? {
                ...phase,
                steps: [
                  ...phase.steps,
                  {
                    id: "verify-list",
                    intent: "List scripts",
                    targetRefs: ["package.json"],
                    actionSummary: "List scripts",
                    expectedOutcome: "Scripts listed",
                    verification: "npm run",
                    expectOutput: "desktop:test",
                    riskLevel: "low" as const,
                  },
                ],
              }
            : phase,
        ),
      },
      input(),
    );
    expect(next.verification.commands).not.toContain("npm run");
    expect(
      next.phases[1]?.steps.find((step) => step.id === "verify-list")
        ?.verification,
    ).toBeUndefined();
  });

  it("drops a Verify row whose only command was removed", () => {
    const base = plan();
    const next = dropUnsoundPlanVerification(
      {
        ...base,
        phases: base.phases.map((phase) =>
          phase.id === "phase-verify"
            ? {
                ...phase,
                steps: [
                  ...phase.steps,
                  {
                    id: "verify-dev",
                    intent: "Start dev server",
                    targetRefs: ["package.json"],
                    actionSummary: "Run the dev server",
                    expectedOutcome: "Server up",
                    verification: "npm run dev",
                    riskLevel: "low" as const,
                  },
                ],
              }
            : phase,
        ),
      },
      input(),
    );
    const ids = next.phases[1]?.steps.map((step) => step.id) ?? [];
    expect(ids).not.toContain("verify-dev");
    expect(ids).toContain("verify-unit");
  });

  it("keeps one Verify row when every command was removed", () => {
    const base = plan();
    const next = dropUnsoundPlanVerification(
      {
        ...base,
        phases: base.phases.map((phase) =>
          phase.id === "phase-verify"
            ? {
                ...phase,
                steps: [
                  {
                    id: "verify-list",
                    intent: "List scripts",
                    targetRefs: ["package.json"],
                    actionSummary: "List scripts",
                    expectedOutcome: "Scripts listed",
                    verification: "npm run",
                    riskLevel: "low" as const,
                  },
                ],
              }
            : phase,
        ),
      },
      input(),
    );
    const steps = next.phases[1]?.steps ?? [];
    expect(steps.map((step) => step.id)).toEqual(["verify-list"]);
    expect(steps[0]?.verification).toBeUndefined();
  });

  it("does not drop non-Verify rows whose command was removed", () => {
    const base = plan();
    const next = dropUnsoundPlanVerification(
      {
        ...base,
        phases: base.phases.map((phase) =>
          phase.id === "phase-change"
            ? {
                ...phase,
                steps: phase.steps.map((step) => ({
                  ...step,
                  verification: "npm run",
                })),
              }
            : phase,
        ),
      },
      input(),
    );
    expect(next.phases[0]?.steps.map((step) => step.id)).toEqual(["change-1"]);
  });
});
