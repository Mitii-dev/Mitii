import { describe, expect, it } from "vitest";

import { decisionDirectionSchema } from "../../../contracts/host/output/RunEventDiagnostics";
import { decisionProgressFields } from "../../../helpers/reliability/DecisionProgressFields";

describe("decisionProgressFields direction", () => {
  it("carries the request-understanding vote and flags the deterministic fallback", () => {
    const fields = decisionProgressFields({
      assessment: {
        primaryTaskIntent: "diagnose",
        interactionIntent: "act",
        reasonCodes: [
          "officer",
          "assess_llm_retry",
          "assess_llm_fallback_deterministic",
        ],
      },
    });
    expect(fields.direction).toEqual({
      primaryTaskIntent: "diagnose",
      interactionIntent: "act",
      fallback: true,
      reasonCodes: [
        "assess_llm_retry",
        "assess_llm_fallback_deterministic",
        "officer",
      ],
    });
    expect(() => decisionDirectionSchema.parse(fields.direction)).not.toThrow();
  });

  it("keeps assessor codes when the ballot sends many of its own", () => {
    const ballotCodes = Array.from({ length: 20 }, (_, index) => `ballot_${index}`);
    const fields = decisionProgressFields({
      assessment: {
        primaryTaskIntent: "bugfix",
        reasonCodes: [...ballotCodes, "assess_direction_llm"],
      },
    });
    expect(fields.direction?.fallback).toBe(false);
    expect(fields.direction?.reasonCodes[0]).toBe("assess_direction_llm");
    expect(fields.direction?.reasonCodes).toHaveLength(12);
  });

  it("omits direction when no assessment was recorded", () => {
    expect(decisionProgressFields({})).not.toHaveProperty("direction");
    expect(
      decisionProgressFields({ assessment: { primaryTaskIntent: "  " } }),
    ).not.toHaveProperty("direction");
  });
});
