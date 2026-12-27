import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../constants";
import type { PlanArtifact, PlanStep, PlanningParsedInput } from "../../../contracts";
import { startsExternalRuntime } from "../../../helpers/demoteExternalRuntimeVerify";
import { dropUnsoundPlanVerification } from "../../../helpers/dropUnsoundPlanVerification";
import { extractPackageScripts } from "../../../helpers/extractPackageScripts";

const MANIFEST = JSON.stringify(
  {
    name: "suite",
    scripts: {
      "test:profile": "node scripts/runProfile.js",
      "desktop:test": "wdio run wdio.desktop.conf.ts",
      "e2e": "npm run desktop:test",
      "pw:list": "playwright test --list",
    },
  },
  null,
  2,
);

function input(): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Add suite profiles",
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
    discoveryBrief: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Add suite profiles",
      filesRead: [{ path: "package.json", reason: "discovery_tool_read", excerpt: MANIFEST }],
      targets: [],
      proposedChangeSurfaces: [],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "medium",
    },
  } as PlanningParsedInput;
}

function verifyStep(id: string, verification: string): PlanStep {
  return {
    id,
    intent: id,
    targetRefs: ["package.json"],
    actionSummary: id,
    expectedOutcome: "passes",
    verification,
    riskLevel: "low",
  };
}

function plan(steps: PlanStep[], commands: string[]): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add suite profiles",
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
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps,
        dependencies: [],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

describe("demoteExternalRuntimeVerify", () => {
  it("moves a live browser suite to manual QA when a runnable Verify step exists", () => {
    const next = dropUnsoundPlanVerification(
      plan(
        [
          verifyStep("verify-list", "npm run test:profile -- --list"),
          verifyStep("verify-desktop", "npm run desktop:test"),
        ],
        ["npm run desktop:test"],
      ),
      input(),
    );
    const ids = next.phases[0]?.steps.map((step) => step.id);
    expect(ids).toEqual(["verify-list"]);
    expect(next.verification.commands).not.toContain("npm run desktop:test");
    expect(next.verification.manualQa).toContain(
      "Run `npm run desktop:test` where a browser/device is available",
    );
  });

  it("keeps the live suite when it is the only Verify step", () => {
    const next = dropUnsoundPlanVerification(
      plan([verifyStep("verify-desktop", "npm run desktop:test")], ["npm run desktop:test"]),
      input(),
    );
    expect(next.phases[0]?.steps.map((step) => step.id)).toEqual(["verify-desktop"]);
    expect(next.verification.commands).toEqual(["npm run desktop:test"]);
    expect(next.verification.manualQa).toEqual([]);
  });

  it("resolves scripts that call other scripts and direct runner commands", () => {
    const scripts = extractPackageScripts("package.json", MANIFEST);
    expect(startsExternalRuntime("npm run e2e", scripts)).toBe(true);
    expect(startsExternalRuntime("pnpm desktop:test", scripts)).toBe(true);
    expect(startsExternalRuntime("npx playwright test", scripts)).toBe(true);
    expect(startsExternalRuntime("npm run pw:list", scripts)).toBe(false);
    expect(startsExternalRuntime("npm run desktop:test -- --dry-run", scripts)).toBe(false);
    expect(startsExternalRuntime("npm run test:profile -- --list", scripts)).toBe(false);
    expect(startsExternalRuntime("npm test", scripts)).toBe(false);
  });
});
