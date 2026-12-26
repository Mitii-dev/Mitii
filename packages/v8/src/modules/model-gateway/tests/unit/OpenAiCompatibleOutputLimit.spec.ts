import { describe, expect, it } from "vitest";

import { OpenAiCompatibleLlmPort } from "../../index";

async function sentMaxTokens(options: {
  maximumOutputTokens?: number;
  requested: number;
  contextWindowTokens?: number;
}): Promise<number | undefined> {
  let body: { max_tokens?: number } = {};
  const port = new OpenAiCompatibleLlmPort({
    baseUrl: "https://example.test/v1",
    model: "qwen4-35b-a3b",
    capabilities: {
      contextWindowTokens: options.contextWindowTokens ?? 32_768,
      ...(options.maximumOutputTokens
        ? { maximumOutputTokens: options.maximumOutputTokens }
        : {}),
    },
    fetchImpl: async (_url, init) => {
      body = JSON.parse(String(init?.body ?? "{}")) as { max_tokens?: number };
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: { role: "assistant", content: "{}" },
              finish_reason: "stop",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    },
  });

  for await (const _event of port.complete({
    messages: [
      { role: "system", content: "Draft a plan." },
      { role: "user", content: "Restructure the library." },
    ],
    maximumOutputTokens: options.requested,
    stream: false,
  })) {
    // drain
  }
  return body.max_tokens;
}

describe("OpenAiCompatibleLlmPort output limit", () => {
  it("lets a 12,000-token plan-draft request exceed the soft 25% output default", async () => {
    expect(await sentMaxTokens({ requested: 12_000 })).toBe(12_000);
  });

  it("adds the thinking cap onto a plan-draft max_tokens request", async () => {
    let body: { max_tokens?: number } = {};
    const port = new OpenAiCompatibleLlmPort({
      baseUrl: "https://example.test/v1",
      model: "qwen4-35b-a3b",
      capabilities: { contextWindowTokens: 32_768 },
      fetchImpl: async (_url, init) => {
        body = JSON.parse(String(init?.body ?? "{}")) as { max_tokens?: number };
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: { role: "assistant", content: "{}" },
                finish_reason: "stop",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });
    for await (const _event of port.complete({
      messages: [
        { role: "system", content: "Draft a plan." },
        { role: "user", content: "Restructure the library." },
      ],
      maximumOutputTokens: 16_000,
      reasoning: {
        enabled: true,
        effort: "medium",
        includeInResponse: false,
        maximumTokens: 4_096,
      },
      stream: false,
    })) {
      // drain
    }
    expect(body.max_tokens).toBe(20_096);
  });

  it("keeps a request above the plan-draft allowance at the soft default", async () => {
    expect(await sentMaxTokens({ requested: 32_000 })).toBe(8_192);
  });

  it("keeps requests within the soft default unchanged", async () => {
    expect(await sentMaxTokens({ requested: 2_000 })).toBe(2_000);
  });

  it("honors an explicit provider output limit", async () => {
    expect(
      await sentMaxTokens({ requested: 12_000, maximumOutputTokens: 8_192 }),
    ).toBe(8_192);
  });

  it("keeps expanded output inside the context window", async () => {
    const sent = await sentMaxTokens({
      requested: 12_000,
      contextWindowTokens: 16_000,
    });
    expect(sent).toBeLessThanOrEqual(16_000);
    expect(sent).toBeGreaterThan(4_000);
  });

  it("keeps the soft default when a larger context window already allows the plan draft", async () => {
    expect(
      await sentMaxTokens({
        requested: 12_000,
        contextWindowTokens: 131_072,
      }),
    ).toBe(12_000);
  });
});
