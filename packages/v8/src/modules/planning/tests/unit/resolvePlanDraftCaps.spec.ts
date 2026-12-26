import { describe, expect, it } from "vitest";

import { resolvePlanDraftCaps } from "../../helpers/resolvePlanDraftCaps";

describe("resolvePlanDraftCaps", () => {
  it("gives agent internal drafts a small thinking cap and 12k JSON", () => {
    expect(
      resolvePlanDraftCaps({
        mode: "agent",
        route: "execute",
        planningDepth: "internal",
      }),
    ).toEqual({
      thinkingCapTokens: 1_024,
      planCapTokens: 12_000,
      reasoningEffort: "low",
    });
  });

  it("gives Plan mode and visible drafts the larger caps", () => {
    expect(resolvePlanDraftCaps({ mode: "plan" }).planCapTokens).toBe(16_000);
    expect(
      resolvePlanDraftCaps({
        mode: "agent",
        planningDepth: "visible",
      }).thinkingCapTokens,
    ).toBe(4_096);
  });
});
