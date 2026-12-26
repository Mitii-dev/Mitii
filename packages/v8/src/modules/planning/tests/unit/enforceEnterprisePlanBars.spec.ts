import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../constants";
import type { PlanArtifact, PlanningParsedInput } from "../../contracts";
import { enforceEnterprisePlanBars } from "../../helpers/enforceEnterprisePlanBars";
import { renderSkillPlanningOutline } from "../../adapters/llm/discoveredPlanPrompt";

function baseInput(
  overrides: Partial<PlanningParsedInput> = {},
): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Migrate packages/cases into a Build-ready phased plan",
    mode: "plan",
    route: "plan",
    planningDepth: "visible",
    explorationDepth: "auto",
    evidence: {
      primaryIntent: "architecture",
      secondaryIntents: [],
      scope: "multi_package",
      complexity: "complex",
      risk: "high",
      clarity: "clear",
      taskSize: "large",
      targets: [{ kind: "folder", value: "packages/cases", explicit: true }],
      constraints: ["Incremental"],
      requestedOutcomes: ["Migrate cases"],
      recommendsPlanning: true,
      recommendsVerification: true,
      changeImpact: ["code"],
    },
    budgetTokens: 2_000,
    discoveryBrief: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Migrate packages/cases",
      filesRead: [
        { path: "packages/cases/src/index.ts", reason: "entrypoint" },
      ],
      targets: [
        { kind: "folder", value: "packages/cases", explicit: true, reason: "ask" },
      ],
      proposedChangeSurfaces: [
        {
          path: "packages/cases/src/index.ts",
          actionHint: "Change",
          riskLevel: "medium",
          evidence: "observed",
        },
      ],
      discoveredConstraints: [],
      verificationHints: [{ kind: "test", reason: "unit" }],
      openQuestions: [],
      confidence: "high",
    },
    ...overrides,
  } as PlanningParsedInput;
}

function enterprisePlan(overrides: Partial<PlanArtifact> = {}): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Migrate packages/cases incrementally",
    assumptions: ["Keep stable IDs"],
    openQuestions: [],
    contextReviewed: [
      { kind: "file", ref: "packages/cases/src/index.ts" },
    ],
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
        purpose: "Move cases package",
        steps: [
          {
            id: "step-1",
            intent: "Relocate cases entry",
            targetRefs: ["packages/cases/src/index.ts"],
            actionSummary: "Move entrypoint under new ownership",
            expectedOutcome: "Entrypoint resolves",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: ["Entry moves"],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps: [
          {
            id: "step-v",
            intent: "Run package tests",
            targetRefs: ["packages/cases"],
            actionSummary: "pnpm --filter @mitii/cases test",
            expectedOutcome: "Tests pass",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-change"],
        successCriteria: ["Green"],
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
      checks: ["pnpm --filter @mitii/cases test"],
      manualQa: [],
      commands: ["pnpm --filter @mitii/cases test"],
    },
    rollback: "Revert package move",
    approvalRequired: true,
    processHintsApplied: [],
    ...overrides,
  };
}

describe("enforceEnterprisePlanBars", () => {
  it("rejects meta-plans that only ask to produce a plan", () => {
    const result = enforceEnterprisePlanBars({
      plan: enterprisePlan({
        objective: "Produce a migration plan for cases",
        phases: [
          {
            id: "phase-change",
            name: "Change",
            purpose: "Plan",
            steps: [
              {
                id: "s1",
                intent: "Write a migration plan",
                targetRefs: ["packages/cases/src/index.ts"],
                actionSummary: "Draft the plan document",
                expectedOutcome: "Plan exists",
                riskLevel: "low",
              },
            ],
            dependencies: [],
            successCriteria: [],
          },
        ],
      }),
      input: baseInput(),
    });
    expect(result.ok).toBe(false);
    expect(result.reasonCodes).toContain("plan_enterprise_meta_plan");
  });

  it("strips invented targetRefs and fails when none remain observed", () => {
    const result = enforceEnterprisePlanBars({
      plan: enterprisePlan({
        phases: [
          {
            id: "phase-change",
            name: "Change",
            purpose: "Edit",
            steps: [
              {
                id: "s1",
                intent: "Touch invented sibling under packages/",
                targetRefs: ["packages/never-seen/App.tsx"],
                actionSummary: "Create App.tsx",
                expectedOutcome: "File exists",
                riskLevel: "low",
              },
            ],
            dependencies: [],
            successCriteria: [],
          },
        ],
      }),
      input: baseInput(),
    });
    expect(result.ok).toBe(false);
    expect(result.reasonCodes).toContain("plan_observed_refs_stripped");
    expect(result.reasonCodes).toContain("plan_observed_refs_empty");
    expect(
      result.plan.phases[0]?.steps[0]?.targetRefs ?? [],
    ).toEqual([]);
  });

  it("allows siblings under an observed file parent, not under folder grandparents", () => {
    const result = enforceEnterprisePlanBars({
      plan: enterprisePlan({
        phases: [
          {
            id: "phase-change",
            name: "Change",
            purpose: "Edit",
            steps: [
              {
                id: "s1",
                intent: "Edit sibling of observed file",
                targetRefs: ["packages/cases/src/migrate.ts"],
                actionSummary: "Add migrate helper",
                expectedOutcome: "Helper exists",
                riskLevel: "low",
              },
            ],
            dependencies: [],
            successCriteria: [],
          },
          enterprisePlan().phases[1]!,
        ],
      }),
      input: baseInput(),
    });
    expect(result.ok).toBe(true);
    expect(result.reasonCodes).toContain("plan_observed_refs_ok");
  });

  it("strips discovery_tool_read junk Change steps (C4)", () => {
    const result = enforceEnterprisePlanBars({
      plan: enterprisePlan({
        phases: [
          {
            id: "phase-change",
            name: "Change",
            purpose: "Edit",
            steps: [
              {
                id: "junk",
                intent: "Peek root",
                targetRefs: ["packages/cases/src/index.ts"],
                actionSummary: "discovery_tool_read of package.json",
                expectedOutcome: "Saw package.json",
                riskLevel: "low",
              },
              {
                id: "real",
                intent: "Relocate cases entry",
                targetRefs: ["packages/cases/src/index.ts"],
                actionSummary: "Move entrypoint under new ownership",
                expectedOutcome: "Entrypoint resolves",
                riskLevel: "medium",
              },
            ],
            dependencies: [],
            successCriteria: [],
          },
          enterprisePlan().phases[1]!,
        ],
      }),
      input: baseInput(),
    });
    expect(result.ok).toBe(true);
    expect(result.reasonCodes).toContain("plan_junk_steps_stripped");
    expect(
      result.plan.phases[0]?.steps.map((step) => step.id) ?? [],
    ).toEqual(["real"]);
  });

  it("passes decision-complete large plan with assumptions, verify, risks", () => {
    const result = enforceEnterprisePlanBars({
      plan: enterprisePlan(),
      input: baseInput(),
    });
    expect(result.ok).toBe(true);
    expect(result.reasonCodes).toContain("plan_enterprise_outline_ok");
    expect(result.reasonCodes).toContain("plan_observed_refs_ok");
    expect(result.reasonCodes).toContain("plan_decision_complete");
  });

  it("fails large plans with TBD approach", () => {
    const result = enforceEnterprisePlanBars({
      plan: enterprisePlan({
        phases: [
          {
            id: "phase-change",
            name: "Change",
            purpose: "Later",
            steps: [
              {
                id: "s1",
                intent: "Approach TBD",
                targetRefs: ["packages/cases/src/index.ts"],
                actionSummary: "Figure out later how to migrate",
                expectedOutcome: "Something",
                riskLevel: "low",
              },
            ],
            dependencies: [],
            successCriteria: [],
          },
          enterprisePlan().phases[1]!,
        ],
      }),
      input: baseInput(),
    });
    expect(result.ok).toBe(false);
    expect(result.reasonCodes).toContain("plan_decision_incomplete_tbd");
  });
});

describe("renderSkillPlanningOutline", () => {
  it("injects Planning: outline from skills without playbook dump", () => {
    const outline = renderSkillPlanningOutline(
      baseInput({
        skills: [
          {
            id: "medium-planning",
            name: "medium-planning",
            content: [
              "Planning:",
              "Change:",
              "- Split ownership by package",
              "- Wire targetRefs to observed files",
              "Verify:",
              "- Run focused package tests",
              "",
              "## Playbook",
              "- Long essay that must not appear",
            ].join("\n"),
          },
        ],
      }),
    );
    expect(outline).toBeTruthy();
    expect(outline).toContain("skill_planning_outline");
    expect(outline).toContain("Split ownership by package");
    expect(outline).not.toContain("Long essay");
  });

  it("injects the visible planning spec without other depths or playbook", () => {
    const outline = renderSkillPlanningOutline(
      baseInput({
        evidence: {
          primaryIntent: "feature",
          secondaryIntents: [],
          interactionIntent: "plan",
          scope: "package",
          complexity: "moderate",
          risk: "medium",
          clarity: "clear",
          taskSize: "medium",
          targets: [{ kind: "folder", value: "src/auth", explicit: true }],
          constraints: [],
          requestedOutcomes: [],
          recommendsPlanning: true,
          recommendsVerification: true,
          changeImpact: ["code"],
        },
        skills: [
          {
            id: "planning-visible",
            name: "planning-visible",
            content: [
              "# Planning",
              "",
              "## Artifact",
              "- findings, rules, write, mustRead",
              "",
              "## Small",
              "- one write set only",
              "",
              "## Medium",
              "- findings first across a few files",
              "",
              "## Large",
              "- named phases and risks",
              "",
              "# Playbook",
              "- Long essay that must not appear",
            ].join("\n"),
          },
        ],
      }),
    );
    expect(outline).toContain("findings, rules, write, mustRead");
    expect(outline).toContain("findings first across a few files");
    expect(outline).not.toContain("one write set only");
    expect(outline).not.toContain("named phases and risks");
    expect(outline).not.toContain("Long essay");
  });

  it("rejects a Change step that names a created file but leaves write empty", () => {
    const plan = enterprisePlan();
    plan.phases[0]!.steps[0] = {
      ...plan.phases[0]!.steps[0]!,
      actionSummary: "Create scripts/runProfile.ts for the profile CLI",
      write: [],
    };
    const result = enforceEnterprisePlanBars({
      plan,
      input: baseInput(),
    });
    expect(result.ok).toBe(false);
    expect(result.reasonCodes).toContain("plan_enterprise_empty_write");
  });
});
