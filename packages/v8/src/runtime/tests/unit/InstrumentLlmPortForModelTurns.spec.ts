import { describe, expect, it } from "vitest";

import { instrumentLlmPortForModelTurns } from "../../adapters/model/InstrumentLlmPortForModelTurns";
import type { LlmPort } from "../../../modules/model-gateway";

describe("instrumentLlmPortForModelTurns", () => {
  it("emits model_turn with usage for each completed LLM call", async () => {
    const events: Array<Record<string, unknown>> = [];
    const usages: Array<{ inputTokens?: number; outputTokens?: number }> = [];
    let turn = 0;

    const llm: LlmPort = {
      capabilities: {},
      async *complete() {
        yield {
          type: "completed" as const,
          finishReason: "stop" as const,
          usage: { inputTokens: 40, outputTokens: 12 },
        };
      },
    };

    const wrapped = instrumentLlmPortForModelTurns(llm, {
      sink: {
        push(event) {
          events.push(event as Record<string, unknown>);
        },
      },
      getRunId: () => "run_plan",
      nextTurnIndex: () => {
        turn += 1;
        return turn;
      },
      onUsage: (usage) => usages.push(usage),
    });

    for await (const _ of wrapped.complete({
      messages: [{ role: "user", content: "hi" }],
    })) {
      // drain
    }

    expect(events).toEqual([
      expect.objectContaining({
        type: "model_turn",
        runId: "run_plan",
        turnIndex: 1,
        inputTokens: 40,
        outputTokens: 12,
        finishReason: "stop",
      }),
    ]);
    expect(usages).toEqual([{ inputTokens: 40, outputTokens: 12 }]);
  });

  it("still emits model_turn when completed has no usage", async () => {
    const events: Array<Record<string, unknown>> = [];
    const llm: LlmPort = {
      capabilities: {},
      async *complete() {
        yield { type: "content_delta" as const, content: "ok" };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };

    const wrapped = instrumentLlmPortForModelTurns(llm, {
      sink: { push: (event) => events.push(event as Record<string, unknown>) },
      getRunId: () => "run_x",
    });

    for await (const _ of wrapped.complete({
      messages: [{ role: "user", content: "hi" }],
    })) {
      // drain
    }

    expect(events).toEqual([
      expect.objectContaining({
        type: "model_turn",
        runId: "run_x",
        turnIndex: 1,
        finishReason: "stop",
      }),
    ]);
  });
});
