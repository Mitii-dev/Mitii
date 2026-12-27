import { describe, expect, it } from "vitest";

import type { PlanningTaskEvidence } from "../../../contracts";
import { buildVerifySteps } from "../../../helpers/draftVerifySteps";
import { PLAN_STEP_PATH_LIMITS } from "../../../rules";

const evidence: PlanningTaskEvidence = {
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
};

const declaredScripts = [
  "npm run test",
  "npm run test:unit",
  "npm run test:e2e",
  "npm run lint",
  "npm run typecheck",
  "npm run build",
  "npm run format:check",
  "npm run dev",
];

describe("buildVerifySteps", () => {
  it("collapses eight declared scripts into one read-only Verify row", () => {
    const targetRefs = Array.from({ length: 12 }, (_, i) => `src/m${i}.ts`);
    const steps = buildVerifySteps(evidence, "Add suite helpers", targetRefs, {
      checks: ["lint", "typecheck", "tests"],
      manualQa: [],
      commands: declaredScripts,
    });
    expect(steps).toHaveLength(1);
    const [verify] = steps;
    expect(verify?.write).toEqual([]);
    expect(verify?.verification).toBeUndefined();
    expect(verify?.targetRefs.length).toBeLessThanOrEqual(
      PLAN_STEP_PATH_LIMITS.mustRead,
    );
    expect(verify?.actionSummary).toContain("`npm run test:unit`");
    expect(verify?.actionSummary).not.toContain("`npm run dev`");
  });

  it("prefers test files among the read refs when tests are wanted", () => {
    const steps = buildVerifySteps(
      evidence,
      "Fix parser",
      ["src/a.ts", "src/b.ts", "src/parser.spec.ts"],
      { checks: ["tests"], manualQa: [], commands: [] },
    );
    expect(steps[0]?.targetRefs[0]).toBe("src/parser.spec.ts");
    expect(steps[0]?.actionSummary).toMatch(/focused tests/);
  });

  it("emits a row without refs when no targets are known", () => {
    const steps = buildVerifySteps(evidence, "Tidy", [], {
      checks: [],
      manualQa: [],
      commands: [],
    });
    expect(steps).toHaveLength(1);
    expect(steps[0]?.targetRefs).toEqual([]);
    expect(steps[0]?.write).toEqual([]);
    expect(steps[0]?.actionSummary).toMatch(/applicable automated/);
  });
});
