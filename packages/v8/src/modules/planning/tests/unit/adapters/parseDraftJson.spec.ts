import { describe, expect, it } from "vitest";

import { parseDraftJson } from "../../../adapters/llm/modelJson";
import { coerceDiscoveredPlanDraft } from "../../../adapters/llm/coerceDiscoveredPlanDraft";

describe("parseDraftJson", () => {
  it("keeps all steps from a top-level array (not only the last object)", () => {
    const text = JSON.stringify([
      {
        type: "Change",
        intent: "Add inventory script",
        actionSummary: "Add inventory script to package.json",
        targetRefs: ["package.json"],
        expectedOutcome: "Script exists",
      },
      {
        type: "Change",
        intent: "Create packages/cases loader",
        actionSummary: "Create packages/cases/src/loader.js",
        targetRefs: ["packages/cases/src/loader.js"],
        expectedOutcome: "Loader exists",
      },
      {
        type: "Verify",
        intent: "Run tests",
        actionSummary: "Run pnpm test",
        targetRefs: [],
        expectedOutcome: "Tests pass",
      },
    ]);

    const raw = parseDraftJson(text);
    const draft = coerceDiscoveredPlanDraft(raw);
    expect(draft?.steps.length).toBe(3);
    expect(draft?.steps[0]?.phaseHint).toBe("change");
    expect(draft?.steps[2]?.phaseHint).toBe("verify");
  });

  it("still parses {steps:[...]} objects", () => {
    const raw = parseDraftJson(
      JSON.stringify({
        steps: [
          {
            phaseHint: "change",
            intent: "Edit loader",
            actionSummary: "Update loader paths",
            targetRefs: ["packages/runner/src/loader.js"],
            expectedOutcome: "Paths updated",
          },
          {
            phaseHint: "verify",
            intent: "Typecheck",
            actionSummary: "Run pnpm typecheck",
            targetRefs: [],
            expectedOutcome: "Clean typecheck",
          },
        ],
      }),
    );
    const draft = coerceDiscoveredPlanDraft(raw);
    expect(draft?.steps.length).toBe(2);
  });
});
