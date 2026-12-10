import { describe, expect, it } from "vitest";

import { buildOpenQuestions } from "../../../helpers/draftPlanEvidence";
import type {
  DiscoveryBrief,
  PlanningTaskEvidence,
} from "../../../contracts";

function evidence(
  clarity: PlanningTaskEvidence["clarity"],
): PlanningTaskEvidence {
  return {
    clarity,
    primaryIntent: "feature",
    taskSize: "medium",
    scope: "multi_file",
    risk: "medium",
    targets: [],
    constraints: [],
    requestedOutcomes: [],
  } as PlanningTaskEvidence;
}

describe("buildOpenQuestions (D17)", () => {
  it("keeps clarity templates when soft unclear even with discovery surfaces", () => {
    const brief = {
      confidence: "medium",
      proposedChangeSurfaces: [{ path: "src/a.ts", reason: "touch" }],
      openQuestions: ["Discovery gap?"],
      filesRead: ["src/a.ts"],
    } as DiscoveryBrief;
    const questions = buildOpenQuestions(evidence("unclear"), [], brief);
    expect(questions.some((q) => /in scope/i.test(q))).toBe(true);
    expect(questions).toContain("Discovery gap?");
  });

  it("drops clarity templates when clear and discovery is grounded", () => {
    const brief = {
      confidence: "medium",
      proposedChangeSurfaces: [{ path: "src/a.ts", reason: "touch" }],
      openQuestions: ["Only discovery"],
      filesRead: ["src/a.ts"],
    } as DiscoveryBrief;
    const questions = buildOpenQuestions(evidence("clear"), [], brief);
    expect(questions).toEqual(["Only discovery"]);
  });
});
