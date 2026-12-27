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
import type { LlmPort } from "../../../modules/model-gateway";
import { completeViaLlmPort } from "../../adapters/model/CompleteViaLlmPort";
import { RUNTIME_REASON_CODES } from "../../constants";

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

  it("flags a length stop whose answer is only reasoning standing in for content", () => {
    const standIn = {
      ...burn,
      text: "Let me think about which file to edit first...",
      reasonCodes: ["runtime_model_via_llm_port", RUNTIME_REASON_CODES.model_reasoning_as_answer],
    };
    expect(isReasoningBurn(standIn)).toBe(true);
    expect(isReasoningBurn({ ...standIn, finishReason: "stop" })).toBe(false);
    expect(
      isReasoningBurn({ ...standIn, toolCalls: [{ callId: "c", toolId: "read_file", args: {} }] }),
    ).toBe(false);
    expect(isReasoningBurn({ ...standIn, reasonCodes: ["runtime_model_via_llm_port"] })).toBe(false);
  });

  it("regression: a thinking-only length stop through completeViaLlmPort widens the next turn", async () => {
    const llm: LlmPort = {
      id: "thinking-only",
      capabilities: {
        modelId: "thinking/test",
        supportsStreaming: true,
        supportsTools: true,
        supportsParallelToolCalls: false,
        supportsVision: false,
        supportsStructuredOutput: false,
        supportsReasoning: true,
        supportsPromptCaching: false,
        supportsEmbeddings: false,
        contextWindowTokens: 80_000,
        maximumOutputTokens: 8_000,
      },
      async *complete() {
        yield { type: "reasoning_delta" as const, reasoning: "I should read the config first, then..." };
        yield { type: "completed" as const, finishReason: "length" as const };
      },
    };
    const response = await completeViaLlmPort(llm).complete({
      messages: [{ role: "user", content: "add run profiles" }],
      tools: [],
    });
    expect(response.text.length).toBeGreaterThan(0);
    const lastTurn = nextLastTurn({}, response);
    expect(lastTurn.reasoningBurn).toBe(true);
    expect(reasoningBurnNote(lastTurn)).toEqual([{ role: "user", content: REASONING_BURN_NOTE }]);
    expect(outputLimitField(budget(80_000, 8_000), lastTurn).maximumOutputTokens).toBeGreaterThan(8_000);
  });
});
