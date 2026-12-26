import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../constants";
import { isDiscoveredPlanDraftReady } from "../../helpers/discoveredPlanDraftReady";
import type { PlanningParsedInput } from "../../contracts";

function layoutInput(): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query:
      "Migrate older case / folder layout into a clean canonical structure under cases/",
    mode: "plan",
    route: "plan",
    planningDepth: "visible",
    evidence: {
      primaryIntent: "refactor",
      secondaryIntents: [],
      interactionIntent: "plan",
      scope: "multi_file",
      complexity: "complex",
      risk: "medium",
      clarity: "clear",
      targets: [],
      constraints: [],
      requestedOutcomes: ["canonical layout"],
      recommendsPlanning: true,
      recommendsVerification: true,
      changeImpact: ["code"],
      taskSize: "large",
    },
    discoveryBrief: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective:
        "Migrate older case / folder layout into a clean canonical structure",
      filesRead: [
        {
          path: "packages/runner/src/catalog.js",
          reason: "discovery_tool_read",
        },
      ],
      targets: [],
      proposedChangeSurfaces: [
        {
          path: "packages/runner/src/catalog.js",
          actionHint: "Edit",
          riskLevel: "low",
          evidence: "discovery_tool_read",
        },
      ],
      discoveredConstraints: [],
      verificationHints: [
        {
          kind: "test",
          command: "pnpm case:validate",
          reason: "case validate",
        },
      ],
      openQuestions: [],
      confidence: "high",
    },
  };
}

describe("isDiscoveredPlanDraftReady", () => {
  it("accepts concrete Change + Verify with commands", () => {
    const ready = isDiscoveredPlanDraftReady({
      verificationCommands: ["pnpm case:validate"],
      steps: [
        {
          phaseHint: "change",
          intent: "Move case loader",
          actionSummary: "Point loader at canonical cases/ paths",
          targetRefs: ["packages/runner/src/loader.js"],
          expectedOutcome: "Loader uses canonical layout",
        },
        {
          phaseHint: "verify",
          intent: "Check catalog",
          actionSummary: "Run `pnpm case:validate`",
          targetRefs: ["package.json"],
          expectedOutcome: "Catalog validates",
        },
      ],
    });
    expect(ready.ok).toBe(true);
    expect(ready.reasonCodes).toContain("draft_ready");
  });

  it("rejects evidence-only Change without Verify", () => {
    const ready = isDiscoveredPlanDraftReady({
      steps: [
        {
          phaseHint: "change",
          intent: "Peek",
          actionSummary: "discovery_tool_read of packages/runner/src/cli.js",
          targetRefs: ["packages/runner/src/cli.js"],
          expectedOutcome: "Saw file",
        },
      ],
    });
    expect(ready.ok).toBe(false);
    expect(ready.reasonCodes).toContain("draft_missing_concrete_change");
    expect(ready.reasonCodes).toContain("draft_missing_verify");
  });

  it("accepts a Verify step that declares the command on verification", () => {
    const ready = isDiscoveredPlanDraftReady({
      steps: [
        {
          phaseHint: "change",
          intent: "Edit loader",
          actionSummary: "Update path join",
          targetRefs: ["packages/runner/src/loader.js"],
          expectedOutcome: "Paths fixed",
        },
        {
          phaseHint: "verify",
          intent: "Check catalog",
          actionSummary: "Run the focused catalog test",
          targetRefs: ["package.json"],
          expectedOutcome: "Catalog validates",
          verification: "pnpm case:validate",
        },
      ],
    });
    expect(ready.ok).toBe(true);
    expect(ready.reasonCodes).toContain("draft_ready");
  });

  it("rejects a Verify command that only lists package scripts", () => {
    const ready = isDiscoveredPlanDraftReady({
      verificationCommands: ["npm run"],
      steps: [
        {
          phaseHint: "change",
          intent: "Edit loader",
          actionSummary: "Update path join",
          targetRefs: ["packages/runner/src/loader.js"],
          expectedOutcome: "Paths fixed",
        },
        {
          phaseHint: "verify",
          intent: "List scripts",
          actionSummary: "Run the script listing",
          targetRefs: ["package.json"],
          expectedOutcome: "Scripts listed",
          verification: "npm run",
        },
      ],
    });
    expect(ready.ok).toBe(false);
    expect(ready.reasonCodes).toContain("draft_verify_hollow_command");
  });

  it("rejects Verify without a real command", () => {
    const ready = isDiscoveredPlanDraftReady({
      steps: [
        {
          phaseHint: "change",
          intent: "Edit loader",
          actionSummary: "Update path join",
          targetRefs: ["packages/runner/src/loader.js"],
          expectedOutcome: "Paths fixed",
        },
        {
          phaseHint: "verify",
          intent: "Check it",
          actionSummary: "Make sure everything looks good",
          targetRefs: [],
          expectedOutcome: "Looks good",
        },
      ],
    });
    expect(ready.ok).toBe(false);
    expect(ready.reasonCodes).toContain("draft_verify_missing_commands");
  });

  it("rejects invented packages/cases on layout asks when input provided", () => {
    const ready = isDiscoveredPlanDraftReady(
      {
        proposedStructure: "packages/cases/src/index.js",
        verificationCommands: ["pnpm test"],
        steps: [
          {
            phaseHint: "change",
            intent: "Phase 1 — Create cases package",
            actionSummary: "Scaffold packages/cases",
            targetRefs: ["packages/cases/src/loader.js"],
            expectedOutcome: "Package exists",
          },
          {
            phaseHint: "verify",
            intent: "Validate",
            actionSummary: "Run `pnpm case:validate`",
            targetRefs: [],
            expectedOutcome: "Exit 0",
          },
        ],
      },
      layoutInput(),
    );
    expect(ready.ok).toBe(false);
    expect(ready.reasonCodes).toContain("draft_invented_unobserved_package");
  });
});
