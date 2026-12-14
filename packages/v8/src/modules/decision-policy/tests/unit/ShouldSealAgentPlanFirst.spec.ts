import { describe, expect, it } from "vitest";

import { shouldSealAgentPlanFirst } from "../../helpers/ShouldSealAgentPlanFirst";

describe("shouldSealAgentPlanFirst", () => {
  it("seals only for agent + visible planning depth", () => {
    expect(
      shouldSealAgentPlanFirst({
        mode: "agent",
        planningDepth: "visible",
        localizedCreate: false,
      }),
    ).toBe(true);
  });

  it("does not seal on high-risk alone (risk is approval, not route)", () => {
    expect(
      shouldSealAgentPlanFirst({
        mode: "agent",
        planningDepth: "internal",
        localizedCreate: false,
      }),
    ).toBe(false);
    expect(
      shouldSealAgentPlanFirst({
        mode: "agent",
        planningDepth: "none",
        localizedCreate: false,
      }),
    ).toBe(false);
  });

  it("skips seal for localized create and non-agent modes", () => {
    expect(
      shouldSealAgentPlanFirst({
        mode: "agent",
        planningDepth: "visible",
        localizedCreate: true,
      }),
    ).toBe(false);
    expect(
      shouldSealAgentPlanFirst({
        mode: "ask",
        planningDepth: "visible",
        localizedCreate: false,
      }),
    ).toBe(false);
  });
});
