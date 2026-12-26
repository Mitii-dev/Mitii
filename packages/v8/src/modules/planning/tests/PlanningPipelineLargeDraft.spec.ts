import { describe, expect, it } from "vitest";

import { PlanningPipeline } from "../index";
import { baseInput, fakeLlm } from "./planningHarness";

const richDraft = {
  objective: "Add config-driven run profiles",
  findings: ["Profiles currently live in WDIO conf files."],
  verificationCommands: ["npm test"],
  steps: [
    {
      phaseHint: "change",
      intent: "Phase 1 — Add the profile registry",
      actionSummary: "Create test/shared/config/runProfiles.ts",
      targetRefs: ["test/shared/config/runProfiles.ts"],
      write: ["test/shared/config/runProfiles.ts"],
      expectedOutcome: "Registry exists",
    },
    {
      phaseHint: "change",
      intent: "Phase 2 — Wire the CLI",
      actionSummary: "Add npm run test:profile",
      targetRefs: ["package.json"],
      write: ["package.json"],
      expectedOutcome: "CLI selects a profile",
    },
    {
      phaseHint: "verify",
      intent: "Verify profile listing",
      actionSummary: "Run `npm test`",
      targetRefs: ["package.json"],
      expectedOutcome: "Tests pass",
      verification: "npm test",
    },
  ],
};

describe("PlanningPipeline large drafts", () => {
  it("seals named phases from the full large draft instead of Change/Verify", async () => {
    const pipeline = new PlanningPipeline({
      llm: fakeLlm([{ content: JSON.stringify(richDraft), finishReason: "stop" }]),
    });
    const result = await pipeline.plan(
      baseInput({
        query: "Add config-driven run profiles",
        mode: "plan",
        route: "plan",
        planningDepth: "visible",
        evidence: {
          primaryIntent: "feature",
          secondaryIntents: [],
          interactionIntent: "plan",
          scope: "repository",
          complexity: "complex",
          risk: "medium",
          clarity: "clear",
          taskSize: "large",
          targets: [
            {
              kind: "file",
              value: "test/shared/config/runProfiles.ts",
              explicit: true,
            },
          ],
          constraints: [],
          requestedOutcomes: ["Add config-driven run profiles"],
          recommendsPlanning: true,
          recommendsVerification: true,
          changeImpact: ["code", "config"],
        },
        discoveryBrief: {
          schemaVersion: 1,
          objective: "Add config-driven run profiles",
          filesRead: [
            { path: "package.json", reason: "scripts" },
            {
              path: "test/shared/config/runProfiles.ts",
              reason: "profile registry",
            },
          ],
          targets: [],
          proposedChangeSurfaces: [
            {
              path: "test/shared/config/runProfiles.ts",
              actionHint: "Change",
              riskLevel: "medium",
              evidence: "profiles should live in config",
            },
            {
              path: "package.json",
              actionHint: "Change",
              riskLevel: "low",
              evidence: "scripts need a profile command",
            },
          ],
          discoveredConstraints: [],
          verificationHints: [
            { kind: "test", command: "npm test", reason: "suite tests" },
          ],
          openQuestions: [],
          confidence: "high",
          readiness: { progressPct: 90, status: "ready", gaps: [] },
        },
        strategyOverride: {
          schemaVersion: 1,
          strategy: "discover_and_plan",
          rationale: "Discovery found the profile surfaces.",
          skipDiscover: true,
          useBuildEvidence: false,
        },
      }),
    );

    expect(result.plan?.phases.map((phase) => phase.name)).toEqual([
      "Add the profile registry",
      "Wire the CLI",
      "Verify",
    ]);
    expect(result.plan?.phases.some((phase) => phase.name === "Change")).toBe(
      false,
    );
  });
});
