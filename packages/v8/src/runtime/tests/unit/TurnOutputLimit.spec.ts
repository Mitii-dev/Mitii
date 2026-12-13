import { describe, expect, it } from "vitest";

import { resolveTurnOutputLimit } from "../../helpers/turn/TurnOutputLimit";

const budget = (window: number, reserve: number, used = 2_000) => ({
  contextWindowTokens: window,
  outputReservedTokens: reserve,
  totalUsedTokens: used,
});

describe("resolveTurnOutputLimit", () => {
  it("follows the run's own window and output reserve", () => {
    expect(resolveTurnOutputLimit({ promptBudget: budget(180_000, 32_000) })).toBe(
      32_000,
    );
  });

  it("uses the reported input size of the previous turn", () => {
    const early = resolveTurnOutputLimit({
      promptBudget: budget(180_000, 32_000),
    });
    const late = resolveTurnOutputLimit({
      promptBudget: budget(180_000, 32_000),
      lastInputTokens: 175_000,
    });
    expect(late).toBeLessThan(early!);
    expect(late).toBeGreaterThan(0);
  });

  it("leaves the turn unlimited when the run has no prompt budget", () => {
    expect(resolveTurnOutputLimit({ promptBudget: undefined })).toBeUndefined();
  });
});
