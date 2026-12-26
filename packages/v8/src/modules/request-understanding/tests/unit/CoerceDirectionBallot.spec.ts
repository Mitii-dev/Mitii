import { describe, expect, it } from "vitest";

import { coerceDirectionBallot } from "../../helpers/direction/CoerceDirectionBallot";
import { taskDirectionAssessmentSchema } from "../../contracts/output/TaskDirectionAssessment";

describe("coerceDirectionBallot", () => {
  it("maps common Officer aliases so Zod can accept the ballot", () => {
    const coerced = coerceDirectionBallot({
      primaryTaskIntent: "refactor",
      interactionIntent: "act",
      difficulty: "medium",
      taskBand: "standard",
      scope: "focus_only",
      planningHint: "short",
      clarityConfidence: 0.8,
      reasonCodes: ["assess_direction_llm"],
    });
    const ballot = taskDirectionAssessmentSchema.parse({
      ...(coerced as object),
      schemaVersion: 1,
    });
    expect(ballot.difficulty).toBe("moderate");
    expect(ballot.taskBand).toBe("small");
    expect(ballot.scope).toBe("single_location");
    expect(ballot.primaryTaskIntent).toBe("refactor");
    expect(ballot.interactionIntent).toBe("act");
  });

  it("coerces string clarification questions into card objects", () => {
    const coerced = coerceDirectionBallot({
      clarificationQuestions: ["Which file should I change?"],
    });
    const ballot = taskDirectionAssessmentSchema.parse({
      schemaVersion: 1,
      primaryTaskIntent: "unclear",
      clarityConfidence: "low",
      ...(coerced as object),
    });
    expect(ballot.clarificationQuestions[0]?.question).toBe(
      "Which file should I change?",
    );
    expect(ballot.clarificationQuestions[0]?.options).toEqual([]);
  });
});
