import { describe, expect, it } from "vitest";

import type { LlmPort, ModelCapabilities, ModelEvent, ModelRequest } from "../../../modules/model-gateway";
import {
  bindAbortToLlmPort,
  bindAbortToModelPort,
} from "../../adapters/model/BindAbortToModelPorts";

const capabilities: ModelCapabilities = {
  modelId: "test/abort",
  supportsStreaming: true,
  supportsTools: false,
  supportsParallelToolCalls: false,
  supportsVision: false,
  supportsStructuredOutput: false,
  supportsReasoning: false,
  supportsPromptCaching: false,
  supportsEmbeddings: false,
  contextWindowTokens: 8_192,
  maximumOutputTokens: 1_000,
};

describe("bindAbortToModelPorts", () => {
  it("forwards abort into planning streams and stops when cancelled", async () => {
    const abort = new AbortController();
    let seen: AbortSignal | undefined;
    const llm: LlmPort = {
      id: "slow",
      capabilities,
      async *complete(
        _request: ModelRequest,
        context?: { abortSignal?: AbortSignal },
      ): AsyncIterable<ModelEvent> {
        seen = context?.abortSignal;
        yield { type: "content_delta", content: "partial" };
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 5_000);
          context?.abortSignal?.addEventListener("abort", () => {
            clearTimeout(timer);
            resolve();
          });
        });
        yield { type: "completed", finishReason: "stop" };
      },
    };
    const bound = bindAbortToLlmPort(llm, abort.signal);
    const started = Date.now();
    const pending = (async () => {
      for await (const _event of bound.complete({
        messages: [{ role: "user", content: "wait" }],
      })) {
        abort.abort();
      }
    })();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(seen).toBe(abort.signal);
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("stops a model call when the run is cancelled", async () => {
    const abort = new AbortController();
    const bound = bindAbortToModelPort(
      {
        complete: () => new Promise(() => undefined),
      },
      abort.signal,
    );
    const pending = bound.complete({ messages: [], tools: [] });
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
