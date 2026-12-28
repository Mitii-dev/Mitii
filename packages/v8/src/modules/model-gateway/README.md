# Model Gateway

The universal plug for language models: one request shape in, one stream of events out, whatever the provider.

## Does
- Normalizes model capabilities (context window, tools support, output ceiling).
- Honors optional `reasoning.maximumTokens` so a draft can reserve thinking separately from the JSON output cap. OpenAI-compatible adapters add that thinking cap onto `max_tokens`. Anthropic sets `thinking.budget_tokens` to the thinking cap and `max_tokens` to thinking plus JSON.
- Streams a provider-neutral `ModelRequest` through an injected `LlmPort` as `ModelEvent`s.
- Honors `reasoning.enabled === false` on OpenAI-compatible endpoints by merging the provider's documented `capabilities.reasoningOffBody` (preset data owned by the host) into the wire body; providers without a documented switch receive nothing extra.
- Reports prompt-cache usage as `cacheHitTokens` / `cacheMissTokens`. OpenAI-compatible endpoints: provider-specific `prompt_cache_hit_tokens` / `prompt_cache_miss_tokens` win; otherwise the standard `prompt_tokens_details.cached_tokens` is the hit count and misses are `prompt_tokens` minus it. A provider that reports no cache field leaves both undefined (unknown, not zero). Anthropic maps `cache_read_input_tokens`.
- Ships adapters for Echo (tests), Anthropic, Gemini, and OpenAI-compatible endpoints (OpenAI, Azure, Ollama, LM Studio, OpenRouter, DeepSeek, Grok/xAI, Groq, Mistral, Together, Fireworks).

## Contract
Works on a contract: validated input in → pipeline/steps → validated output out. Reason codes explain outcomes.

**Input:** `ResolveModelCapabilitiesInput` for capabilities; `LlmPort` + `ModelRequest` (messages, tools, limits) for completion.
**Output:** `ModelCapabilities`; or an `AsyncIterable<ModelEvent>` (content / reasoning / tool-call deltas, usage, then `completed` | `failed` | `cancelled`).
**Pipeline:** `ModelGatewayPipeline` stages: `1-resolve-capabilities` → `2-complete`
**Ports we offer / need:** offers `LlmPort` (`complete`, `capabilities`); adapters (`EchoLlmPort`, `AnthropicLlmPort`, `GeminiLlmPort`, `OpenAiCompatibleLlmPort`) fulfill it. Optional `ModuleLoggerPort`.

## Dependencies
**Upstream (this module uses):** none.
**Downstream (who uses this):** planning, prompt-construction, request-understanding, and the engine (model calls, composition).

## How to use
```ts
import { ModelGatewayPipeline, EchoLlmPort } from "@mitii/v8/modules/model-gateway";

const gateway = new ModelGatewayPipeline();
const capabilities = gateway.resolveCapabilities({ modelId: "local/qwen", contextWindowTokens: 128_000, supportsTools: true });
for await (const event of gateway.complete(new EchoLlmPort({ modelId: "echo/local" }), request)) { /* … */ }
```

## Example
Input:
```json
{ "modelId": "local/qwen", "contextWindowTokens": 128000, "supportsTools": true }
```
Output (illustrative, abbreviated):
```json
{ "modelId": "local/qwen", "contextWindowTokens": 128000, "supportsTools": true, "maximumOutputTokens": 32000 }
```

## Non-responsibilities
Does not build prompts, authorize tools, or run the agent loop. Cursor has no public chat-completions API, so it is not a provider here.
- `reasoning_effort` is negotiated, not assumed: when an OpenAI-compatible endpoint rejects the requested level and lists the levels it supports, the request is retried once with the nearest supported level (weaker on ties) and the result is remembered for the port; a provider that rejects the field outright gets it omitted.
