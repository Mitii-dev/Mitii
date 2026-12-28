import { describe, expect, it } from "vitest";

import { OpenAiCompatibleLlmPort } from "../../index";
import type { ModelEvent } from "../../contracts";
import { mapOpenAiUsage } from "../../helpers/openAiCompatibleWire";

describe("OpenAI-compatible usage mapping", () => {
  it("reads the standard prompt_tokens_details.cached_tokens and derives misses", () => {
    expect(
      mapOpenAiUsage({
        prompt_tokens: 1_000,
        completion_tokens: 20,
        total_tokens: 1_020,
        prompt_tokens_details: { cached_tokens: 768 },
      }),
    ).toEqual({
      inputTokens: 1_000,
      outputTokens: 20,
      totalTokens: 1_020,
      cacheHitTokens: 768,
      cacheMissTokens: 232,
    });
  });

  it("lets provider-specific hit/miss fields win over the standard field", () => {
    const usage = mapOpenAiUsage({
      prompt_tokens: 100,
      completion_tokens: 8,
      prompt_cache_hit_tokens: 70,
      prompt_cache_miss_tokens: 30,
      prompt_tokens_details: { cached_tokens: 64 },
    });
    expect(usage?.cacheHitTokens).toBe(70);
    expect(usage?.cacheMissTokens).toBe(30);

    const hitOnly = mapOpenAiUsage({
      prompt_tokens: 100,
      prompt_cache_hit_tokens: 70,
      prompt_tokens_details: { cached_tokens: 64 },
    });
    expect(hitOnly?.cacheHitTokens).toBe(70);
    expect(hitOnly?.cacheMissTokens).toBeUndefined();
  });

  it("leaves cache counts undefined when the provider reports none", () => {
    for (const details of [undefined, null, {}, { cached_tokens: null }, { cached_tokens: -1 }]) {
      const usage = mapOpenAiUsage({
        prompt_tokens: 50,
        completion_tokens: 5,
        prompt_tokens_details: details,
      });
      expect(usage?.cacheHitTokens).toBeUndefined();
      expect(usage?.cacheMissTokens).toBeUndefined();
    }
  });

  it("keeps a zero cached count as a real zero", () => {
    const usage = mapOpenAiUsage({
      prompt_tokens: 50,
      prompt_tokens_details: { cached_tokens: 0 },
    });
    expect(usage?.cacheHitTokens).toBe(0);
    expect(usage?.cacheMissTokens).toBe(50);
  });

  it("reports standard cache hits through the port's completed event", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
          usage: {
            prompt_tokens: 400,
            completion_tokens: 4,
            total_tokens: 404,
            prompt_tokens_details: { cached_tokens: 384 },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    const port = new OpenAiCompatibleLlmPort({
      baseUrl: "https://example.invalid/v1",
      model: "any-model",
      apiKey: "secret",
      fetchImpl,
    });
    const events: ModelEvent[] = [];
    for await (const event of port.complete({
      messages: [{ role: "user", content: "ping" }],
      stream: false,
    })) {
      events.push(event);
    }
    const completed = events.find((event) => event.type === "completed");
    expect(completed?.type === "completed" && completed.usage?.cacheHitTokens).toBe(384);
    expect(completed?.type === "completed" && completed.usage?.cacheMissTokens).toBe(16);
  });
});
