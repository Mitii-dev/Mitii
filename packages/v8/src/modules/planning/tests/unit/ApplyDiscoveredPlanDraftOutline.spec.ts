import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../constants";
import { applyDiscoveredPlanDraft } from "../../helpers/ApplyDiscoveredPlanDraft";
import type { PlanArtifact, PlanningParsedInput } from "../../contracts";

function outlineSkeleton(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Centralize run profiles",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: ["Do not rewrite the page-object framework"],
    dimensions: {
      scope: "multi_file",
      risk: "medium",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code", "config"],
    },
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
            intent: "Change test/Desktop/pages/NavigationPage.ts",
            actionSummary: "discovery_focus_peek",
            targetRefs: ["test/Desktop/pages/NavigationPage.ts"],
            expectedOutcome: "edited",
            riskLevel: "medium",
          },
          {
            id: "step-change-surface-2",
            intent: "Change test/Desktop/pages/BasePage.ts",
            actionSummary: "discovery_import_follow",
            targetRefs: ["test/Desktop/pages/BasePage.ts"],
            expectedOutcome: "edited",
            riskLevel: "medium",
          },
          {
            id: "step-change-surface-3",
            intent: "Change test/shared/config/testConfig.ts",
            actionSummary: "profiles currently live in WDIO conf",
            targetRefs: ["test/shared/config/testConfig.ts"],
            expectedOutcome: "edited",
            riskLevel: "medium",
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
            id: "step-verify-1",
            intent: "Run tests",
            actionSummary: "pnpm test",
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

function outlineInput(): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query:
      "Put profile definitions in config so adding a new one doesn't mean editing WDIO conf every time.",
    mode: "agent",
    route: "plan",
    planningDepth: "visible",
    evidence: {
      primaryIntent: "feature",
      secondaryIntents: [],
      interactionIntent: "act",
      scope: "multi_file",
      complexity: "moderate",
      risk: "medium",
      clarity: "clear",
      targets: [],
      constraints: ["Do not rewrite the page-object framework"],
      requestedOutcomes: ["Profiles live in config"],
      recommendsPlanning: true,
      recommendsVerification: true,
      changeImpact: ["code", "config"],
      taskSize: "medium",
    },
    discoveryBrief: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective:
        "Put profile definitions in config so adding a new one doesn't mean editing WDIO conf every time.",
      filesRead: [
        { path: "test/shared/config/testConfig.ts", reason: "shared config" },
        { path: "wdio.desktop.conf.ts", reason: "desktop profile wiring" },
        { path: "README.md", reason: "run examples" },
        {
          path: "test/Desktop/pages/NavigationPage.ts",
          reason: "discovery_focus_peek",
        },
      ],
      targets: [],
      proposedChangeSurfaces: [
        {
          path: "test/shared/config/testConfig.ts",
          actionHint: "Change",
          riskLevel: "medium",
          evidence: "profiles should live in config",
        },
        {
          path: "test/Desktop/pages/NavigationPage.ts",
          actionHint: "Change",
          riskLevel: "medium",
          evidence: "discovery_focus_peek",
        },
      ],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "high",
    },
  };
}

describe("applyDiscoveredPlanDraft outline scope", () => {
  it("keeps outline Change steps and drops leftover page-object surfaces", () => {
    const plan = applyDiscoveredPlanDraft({
      skeleton: outlineSkeleton(),
      draft: {
        steps: [
          {
            phaseHint: "change",
            intent: "Outline — move profile definitions into shared config",
            actionSummary: "Add runProfiles.ts and point testConfig at it",
            targetRefs: ["test/shared/config/testConfig.ts"],
            expectedOutcome: "Profiles live in config",
          },
          {
            phaseHint: "change",
            intent: "Outline — update WDIO confs to read config profiles",
            actionSummary: "Read profiles from testConfig instead of inlining",
            targetRefs: ["wdio.desktop.conf.ts"],
            expectedOutcome: "WDIO confs stay thin",
          },
          {
            phaseHint: "change",
            intent: "Outline — document the new profile switch",
            actionSummary: "Update README run examples",
            targetRefs: ["README.md"],
            expectedOutcome: "Docs match the new switch",
          },
          {
            phaseHint: "verify",
            intent: "Run the declared desktop suite",
            actionSummary: "Run the documented desktop profile command",
            targetRefs: ["package.json"],
            expectedOutcome: "Suite starts with the selected profile",
          },
        ],
      },
      input: outlineInput(),
    });

    const changeSteps =
      plan.phases.find((phase) => phase.name === "Change")?.steps ?? [];
    expect(changeSteps.map((step) => step.intent)).toEqual([
      "Outline — move profile definitions into shared config",
      "Outline — update WDIO confs to read config profiles",
      "Outline — document the new profile switch",
    ]);
    expect(
      changeSteps.some((step) =>
        step.targetRefs.some((ref) =>
          /NavigationPage\.ts|BasePage\.ts|SidebarComponent\.ts/.test(ref),
        ),
      ),
    ).toBe(false);
  });

  it("keeps a mixed docs step and strips excluded page-object writes", () => {
    const plan = applyDiscoveredPlanDraft({
      skeleton: outlineSkeleton(),
      draft: {
        steps: [
          {
            phaseHint: "change",
            intent: "Document adding a profile",
            actionSummary: "Rewrite the README run examples",
            targetRefs: [
              "README.md",
              "test/Desktop/pages/NavigationPage.ts",
              "test/Desktop/pages/BasePage.ts",
            ],
            write: [
              "README.md",
              "test/Desktop/pages/NavigationPage.ts",
              "test/Desktop/pages/BasePage.ts",
            ],
            expectedOutcome: "README has copy-paste examples",
          },
          {
            phaseHint: "verify",
            intent: "Check the README recipes",
            actionSummary: "Run the documented typecheck",
            targetRefs: ["README.md"],
            write: ["README.md"],
            expectedOutcome: "Docs match real commands",
          },
        ],
      },
      input: outlineInput(),
    });

    const change = plan.phases.find((phase) => phase.name === "Change")?.steps[0];
    expect(change?.write).toEqual(["README.md"]);
    expect(change?.targetRefs).toEqual(["README.md"]);
    expect(change?.write ?? []).not.toContain(
      "test/Desktop/pages/NavigationPage.ts",
    );

    const verify = plan.phases.find((phase) => /verify/i.test(phase.name))
      ?.steps[0];
    expect(verify?.write).toEqual([]);
  });
});

