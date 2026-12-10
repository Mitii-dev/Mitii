import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../constants";
import {
  assessDraftAntiInvent,
  isLayoutCanonicalizeAsk,
} from "../../helpers/draftAntiInvent";
import type { PlanningParsedInput } from "../../contracts";

function inputWithRunner(): PlanningParsedInput {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: "Migrate case folder layout into canonical structure",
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
      requestedOutcomes: [],
      recommendsPlanning: true,
      recommendsVerification: true,
      changeImpact: ["code"],
      taskSize: "large",
    },
    discoveryBrief: {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Migrate case folder layout",
      filesRead: [
        { path: "packages/runner/src/cli.js", reason: "discovery_tool_read" },
      ],
      targets: [],
      proposedChangeSurfaces: [
        {
          path: "packages/runner/src/cli.js",
          actionHint: "Edit",
          riskLevel: "low",
          evidence: "read",
        },
      ],
      discoveredConstraints: [],
      verificationHints: [],
      openQuestions: [],
      confidence: "medium",
    },
  };
}

describe("draftAntiInvent", () => {
  it("detects layout canonicalize asks", () => {
    expect(
      isLayoutCanonicalizeAsk(
        "Migrate mitii-bench's older case / folder layout into canonical structure",
      ),
    ).toBe(true);
    expect(isLayoutCanonicalizeAsk("Fix null crash in LoginForm.tsx")).toBe(
      false,
    );
  });

  it("flags invented packages/cases against runner-only dig", () => {
    const result = assessDraftAntiInvent({
      input: inputWithRunner(),
      draft: {
        proposedStructure: "packages/cases/\n  src/loader.js",
        steps: [
          {
            phaseHint: "change",
            intent: "Create cases package",
            actionSummary: "Scaffold",
            targetRefs: ["packages/cases/src/loader.js"],
            expectedOutcome: "Created",
          },
        ],
      },
    });
    expect(result.ok).toBe(false);
    expect(result.inventedPaths).toContain("packages/cases");
    expect(result.reasonCodes).toContain("draft_invented_unobserved_package");
  });

  it("allows observed package targets", () => {
    const result = assessDraftAntiInvent({
      input: inputWithRunner(),
      draft: {
        steps: [
          {
            phaseHint: "change",
            intent: "Fix cli",
            actionSummary: "Edit cli",
            targetRefs: ["packages/runner/src/cli.js"],
            expectedOutcome: "Fixed",
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    expect(result.inventedPaths).toEqual([]);
  });
});
