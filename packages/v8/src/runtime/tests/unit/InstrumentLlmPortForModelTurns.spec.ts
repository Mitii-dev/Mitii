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
        type: "prompt_ready",
        runId: "run_plan",
      }),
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

  it("keeps provider usage when the same call reports usage twice", async () => {
    const events: Array<Record<string, unknown>> = [];
    const usages: Array<{ inputTokens?: number; outputTokens?: number }> = [];
    const llm: LlmPort = {
      capabilities: {},
      async *complete() {
        yield {
          type: "usage" as const,
          usage: { inputTokens: 40, outputTokens: 12, cacheHitTokens: 8 },
        };
        yield {
          type: "completed" as const,
          finishReason: "stop" as const,
          usage: { inputTokens: 40, outputTokens: 12, cacheHitTokens: 8 },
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
      onUsage: (usage) => usages.push(usage),
      contextWindowTokens: 250_000,
    });

    for await (const _ of wrapped.complete({
      messages: [{ role: "user", content: "hi" }],
      tools: [
        {
          name: "mcp__memory__store",
          description: "store",
          inputSchema: { type: "object", properties: {} },
        },
      ],
    })) {
      // drain
    }

    const turn = events.find((event) => event.type === "model_turn");
    expect(turn).toEqual(
      expect.objectContaining({
        inputTokens: 40,
        outputTokens: 12,
        cacheHitTokens: 8,
      }),
    );
    expect(usages).toEqual([
      { inputTokens: 40, outputTokens: 12, cacheHitTokens: 8 },
    ]);
    const ready = events.find((event) => event.type === "prompt_ready") as
      | { budget?: { sections?: Array<{ section: string }> }; window?: { mcpTokens?: number } }
      | undefined;
    expect(ready?.budget?.sections?.map((section) => section.section)).toContain(
      "skills",
    );
    expect(ready?.window?.mcpTokens).toBeGreaterThan(0);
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
        type: "prompt_ready",
        runId: "run_x",
      }),
      expect.objectContaining({
        type: "model_turn",
        runId: "run_x",
        turnIndex: 1,
        finishReason: "stop",
      }),
    ]);
  });
});
