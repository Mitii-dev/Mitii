import { describe, expect, it } from "vitest";

import { selectDecisionPlate } from "../../plates/SelectDecisionPlate";

describe("selectDecisionPlate small work with wide scope", () => {
  const ballot = {
    mode: "agent" as const,
    primaryTaskIntent: "config",
    interactionIntent: "act" as const,
    clarityConfidence: "high" as const,
    planningHint: "none" as const,
    taskBand: "small" as const,
    difficulty: "trivial" as const,
    risk: "low" as const,
    message: "clear staged files",
  };

  it("does not seal a plan route for a small, trivial ask only because its scope is repository", () => {
    const plate = selectDecisionPlate({ ...ballot, scope: "repository" });
    expect(plate.route).not.toBe("plan");
    expect(plate.reasonCodes).not.toContain(
      "plate_agent_visible_seals_plan_first",
    );
  });

  it("still seals a plan route when the officer sizes repository-wide work above small", () => {
    const plate = selectDecisionPlate({
      ...ballot,
      scope: "repository",
      taskBand: "medium",
      planningHint: "medium",
    });
    expect(plate.route).toBe("plan");
  });
});
