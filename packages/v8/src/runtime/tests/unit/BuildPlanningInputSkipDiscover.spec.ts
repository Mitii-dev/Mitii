import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../modules/planning";
import { buildPlanningInputFromRuntime } from "../../helpers/plan/BuildPlanningInputFromRuntime";

describe("buildPlanningInputFromRuntime skipDiscover (W6)", () => {
  const assessment = {
    primaryTaskIntent: "fix_bug",
    secondaryTaskIntents: [],
    interactionIntent: "act",
    scope: "package",
    difficulty: "moderate",
    risk: "medium",
    clarityConfidence: "high",
    taskBand: "medium",
    planningHint: "visible",
  } as never;

  const decision = {
    route: "plan",
    planningDepth: "visible",
  } as never;

  it("sets strategyOverride.skipDiscover when discoveryBrief is present", () => {
    const input = buildPlanningInputFromRuntime({
      assessment,
      decision,
      mode: "plan",
      discoveryBrief: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Fix login",
        filesRead: [],
        targets: [],
        proposedChangeSurfaces: [],
        discoveredConstraints: [],
        verificationHints: [],
        openQuestions: [],
        confidence: "medium",
      },
      skipDiscover: true,
    });

    expect(input.strategyOverride?.skipDiscover).toBe(true);
    expect(input.strategyOverride?.strategy).toBe("discover_and_plan");
    expect(input.discoveryBrief?.objective).toBe("Fix login");
  });

  it("omits strategyOverride when dig did not run", () => {
    const input = buildPlanningInputFromRuntime({
      assessment,
      decision,
      mode: "agent",
    });
    expect(input.strategyOverride).toBeUndefined();
  });
});
