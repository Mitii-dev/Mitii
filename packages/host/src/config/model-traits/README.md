# model-traits

Data tables for how providers and model families behave on the wire. The host merges these traits under user and profile capabilities before constructing an `LlmPort`, so V8 stays provider-agnostic.

## Input and output

- Input: preset id (for example `ollama`, `deepseek`) and model id.
- Output: validated `ModelTraits` (`supportsTools`, `supportsStructuredOutput`, `supportsReasoning`, `supportsForcedToolChoice`, `supportsPromptCaching`, `reasoningOffBody`).

## Resolution order

1. `PROVIDER_TRAITS[presetId]`: behavior of the provider's API, whatever model it serves.
2. Every matching `MODEL_FAMILY_TRAITS` entry, in table order: behavior of the model on any provider. Exception: a provider's own `reasoningOffBody` is kept, since the provider owns its wire format; a family body fills in only for providers without one (for example a self-hosted `openai-compatible` server).
3. User and profile capabilities, applied by `createHostLlmPorts`.

Shipped family entries: Qwen models get `chat_template_kwargs.enable_thinking: false` as their reasoning-off body (read by Qwen chat templates on llama.cpp, vLLM and SGLang).

## Adding or removing an entry

- Provider: add a key to `providerTraits.ts` with only documented behavior, and cite the documentation next to it.
- Model family: add `{ id, match: { modelIdPrefix } | { modelIdIncludes }, traits }` to `modelFamilyTraits.ts`.
- Removing an entry returns that provider or model to adapter defaults.

## Failure modes

- Unknown trait keys fail schema validation at resolve time.
- A preset without an entry resolves to `{}`.

## Not responsible for

Context-window and output-limit inference (`resolveEffectiveContextWindow`), API keys, and adapter construction.
