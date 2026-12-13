import { describe, expect, it } from "vitest";

import { OpenAiCompatibleLlmPort } from "../../index";
import type { ModelEvent } from "../../contracts";
import {
  mapEffortToSupported,
  parseReasoningEffortRejection,
} from "../../helpers/reasoningEffort";

const REJECTION =
  '{"error":{"code":400,"message":"reasoning_effort \\"medium\\" is not supported by the chat template, supported levels: low, high, xhigh","type":"invalid_request_error"}}';

describe("reasoning effort helpers", () => {
  it("reads supported levels from a provider rejection", () => {
    expect(parseReasoningEffortRejection(REJECTION)).toEqual({
      kind: "levels",
      levels: ["low", "high", "xhigh"],
    });
  });

  it("omits the field when the provider rejects it without listing levels", () => {
    expect(
      parseReasoningEffortRejection("Unrecognized request argument: reasoning_effort"),
    ).toEqual({ kind: "omit" });
  });

  it("ignores errors unrelated to reasoning effort", () => {
    expect(parseReasoningEffortRejection("model not found")).toBeUndefined();
    expect(parseReasoningEffortRejection(undefined)).toBeUndefined();
  });

  it("maps to the nearest supported level, preferring the weaker on ties", () => {
    expect(mapEffortToSupported("medium", ["low", "high", "xhigh"])).toBe("low");
    expect(mapEffortToSupported("high", ["low", "high"])).toBe("high");
    expect(mapEffortToSupported("xhigh", ["low", "medium"])).toBe("medium");
  });

});

function okResponse(): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: "ok" }, finish_reason: "stop" }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

async function drain(stream: AsyncIterable<ModelEvent>): Promise<ModelEvent[]> {
  const events: ModelEvent[] = [];
  for await (const event of stream) events.push(event);
  return events;
}

function request(effort: "low" | "medium" | "high", enabled = true) {
  return {
    messages: [{ role: "user" as const, content: "hi" }],
    stream: false,
    reasoning: { enabled, effort, includeInResponse: false },
  };
}

describe("OpenAiCompatibleLlmPort reasoning_effort negotiation", () => {
  it("retries once with a supported level and remembers it", async () => {
    const sent: unknown[] = [];
    const fetchImpl: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sent.push(body.reasoning_effort);
      return body.reasoning_effort === "medium"
        ? new Response(REJECTION, { status: 400 })
        : okResponse();
    };
    const port = new OpenAiCompatibleLlmPort({
      model: "local",
      baseUrl: "http://lan.test/v1",
      fetchImpl,
      maxRetries: 0,
    });

    const first = await drain(port.complete(request("medium")));
    expect(first.some((e) => e.type === "failed")).toBe(false);
    expect(sent).toEqual(["medium", "low"]);

    await drain(port.complete(request("medium")));
    expect(sent).toEqual(["medium", "low", "low"]);
  });

  it("drops the field when the provider rejects it without levels", async () => {
    const sent: unknown[] = [];
    const fetchImpl: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      sent.push(body.reasoning_effort);
      return "reasoning_effort" in body
        ? new Response("Unsupported parameter: reasoning_effort", { status: 400 })
        : okResponse();
    };
    const port = new OpenAiCompatibleLlmPort({
      model: "plain",
      baseUrl: "http://lan.test/v1",
      fetchImpl,
      maxRetries: 0,
    });

    const events = await drain(port.complete(request("low")));
    expect(events.some((e) => e.type === "failed")).toBe(false);
    expect(sent).toEqual(["low", undefined]);
  });

  it("surfaces unrelated 400s without a second request", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response("model not found", { status: 400 });
    };
    const port = new OpenAiCompatibleLlmPort({
      model: "x",
      baseUrl: "http://lan.test/v1",
      fetchImpl,
      maxRetries: 0,
    });
    const events = await drain(port.complete(request("high")));
    expect(events.some((e) => e.type === "failed")).toBe(true);
    expect(calls).toBe(1);
  });
});
