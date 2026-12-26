import { describe, expect, it } from "vitest";

import {
  REASONING_BURN_NOTE,
  isReasoningBurn,
  nextLastTurn,
  outputLimitField,
  reasoningBurnNote,
  resolveTurnOutputLimit,
} from "../../helpers/turn/TurnOutputLimit";
import { resolveToolLoopMaxOutputTokens } from "../../../modules/window-budget";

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

  it("widens to the tool-loop window ceiling after a reasoning burn", () => {
    const promptBudget = budget(80_000, 8_000);
    const normal = resolveTurnOutputLimit({ promptBudget, lastInputTokens: 30_000 });
    const widened = resolveTurnOutputLimit({
      promptBudget,
      lastInputTokens: 30_000,
      widenAfterReasoningBurn: true,
    });
    expect(normal).toBe(8_000);
    expect(widened).toBeGreaterThan(normal!);
    expect(widened).toBeLessThanOrEqual(resolveToolLoopMaxOutputTokens(80_000));
  });

  it("still respects leftover context when widened", () => {
    const widened = resolveTurnOutputLimit({
      promptBudget: budget(80_000, 8_000),
      lastInputTokens: 78_000,
      widenAfterReasoningBurn: true,
    });
    expect(widened).toBeLessThan(2_000);
  });

  it("never narrows a reserve already above the tool-loop ceiling", () => {
    const promptBudget = budget(180_000, 60_000);
    expect(
      resolveTurnOutputLimit({ promptBudget, widenAfterReasoningBurn: true }),
    ).toBe(resolveTurnOutputLimit({ promptBudget }));
  });
});

describe("reasoning burn tracking", () => {
  const burn = { finishReason: "length", text: "  ", toolCalls: [], usage: { inputTokens: 40_000 } };

  it("flags a length stop with no content and no tool call", () => {
    expect(isReasoningBurn(burn)).toBe(true);
    expect(isReasoningBurn({ ...burn, text: "{\"partial\"" })).toBe(false);
    expect(isReasoningBurn({ ...burn, finishReason: "stop" })).toBe(false);
    expect(
      isReasoningBurn({ ...burn, toolCalls: [{ callId: "c", toolId: "read_file", args: {} }] }),
    ).toBe(false);
  });

  it("widens only the turn right after the burn and adds one note", () => {
    const afterBurn = nextLastTurn({}, burn);
    expect(afterBurn).toEqual({ inputTokens: 40_000, reasoningBurn: true });
    expect(outputLimitField(budget(80_000, 8_000), afterBurn).maximumOutputTokens).toBeGreaterThan(8_000);
    expect(reasoningBurnNote(afterBurn)).toEqual([{ role: "user", content: REASONING_BURN_NOTE }]);

    const recovered = nextLastTurn(afterBurn, { finishReason: "tool_calls", text: "", toolCalls: [{ callId: "c", toolId: "read_file", args: {} }] });
    expect(recovered).toEqual({ inputTokens: 40_000, reasoningBurn: false });
    expect(outputLimitField(budget(80_000, 8_000), recovered).maximumOutputTokens).toBe(8_000);
    expect(reasoningBurnNote(recovered)).toEqual([]);
  });
});
