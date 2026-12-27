import { describe, expect, it } from "vitest";

import { sanitizePlanStepPaths } from "../../../helpers/sanitizePlanStepPaths";
import type { PlanStep } from "../../../contracts";

const constraints = ["Do not rewrite the page-object framework"];

function step(partial: Partial<PlanStep> & Pick<PlanStep, "intent">): PlanStep {
  return {
    id: "step-1",
    actionSummary: "Update the documented files",
    targetRefs: [],
    expectedOutcome: "Done",
    riskLevel: "low",
    ...partial,
  };
}

describe("sanitizePlanStepPaths", () => {
  it("strips excluded paths from a mixed Change step and keeps allowed writes", () => {
    const sanitized = sanitizePlanStepPaths({
      step: step({
        intent: "Document the registry",
        targetRefs: [
          "README.md",
          "test/Desktop/pages/NavigationPage.ts",
        ],
        write: ["README.md", "test/Desktop/pages/NavigationPage.ts"],
      }),
      constraints,
      changeLike: true,
      verifyPhase: false,
    });

    expect(sanitized?.write).toEqual(["README.md"]);
    expect(sanitized?.targetRefs).toEqual(["README.md"]);
    expect(sanitized?.mustRead ?? []).not.toContain(
      "test/Desktop/pages/NavigationPage.ts",
    );
  });

  it("strips in-file locators from step paths and collapses duplicates", () => {
    const sanitized = sanitizePlanStepPaths({
      step: step({
        intent: "Add profile scripts",
        targetRefs: ["package.json#scripts", "src/a.ts:12", "src/a.ts"],
        write: ["package.json#scripts", "package.json", "src/a.ts:12:3"],
        mustRead: ["README.md#Run"],
      }),
      constraints: [],
      changeLike: true,
      verifyPhase: false,
    });
    expect(sanitized?.write).toEqual(["package.json", "src/a.ts"]);
    expect(sanitized?.targetRefs).toEqual(["package.json", "src/a.ts"]);
    expect(sanitized?.mustRead).toEqual(["README.md"]);
  });

  it("drops a Change step when every path is excluded", () => {
    expect(
      sanitizePlanStepPaths({
        step: step({
          intent: "Rewrite NavigationPage",
          targetRefs: ["test/Desktop/pages/NavigationPage.ts"],
          write: ["test/Desktop/pages/NavigationPage.ts"],
        }),
        constraints,
        changeLike: true,
        verifyPhase: false,
      }),
    ).toBeUndefined();
  });

  it("keeps an explicit empty write and does not copy targetRefs onto verify writes", () => {
    const change = sanitizePlanStepPaths({
      step: step({
        intent: "Keep generated output as scope",
        targetRefs: ["dist/out.js"],
        write: [],
      }),
      constraints: [],
      changeLike: true,
      verifyPhase: false,
    });
    expect(change?.write).toEqual([]);

    const verify = sanitizePlanStepPaths({
      step: step({
        intent: "Run typecheck",
        targetRefs: ["package.json"],
        write: ["package.json"],
      }),
      constraints: [],
      changeLike: false,
      verifyPhase: true,
    });
    expect(verify?.write).toEqual([]);
    expect(verify?.targetRefs).toEqual(["package.json"]);
  });
});
