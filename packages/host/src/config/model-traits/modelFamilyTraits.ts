import type { ModelFamilyTraitsEntry } from './modelTraitsSchema.js';

/**
 * Model-family traits that hold on every provider serving the model.
 * Entries override provider traits; later entries override earlier ones.
 * A provider's own `reasoningOffBody` wins over a family one, because the
 * provider owns its wire format.
 */
export const MODEL_FAMILY_TRAITS: readonly ModelFamilyTraitsEntry[] = [
  // https://qwen.readthedocs.io/en/latest/deployment/vllm.html — Qwen chat templates read
  // `enable_thinking`; llama.cpp, vLLM and SGLang servers forward `chat_template_kwargs`.
  {
    id: 'qwen-chat-template-thinking',
    match: { modelIdIncludes: 'qwen' },
    traits: { reasoningOffBody: { chat_template_kwargs: { enable_thinking: false } } },
  },
];
