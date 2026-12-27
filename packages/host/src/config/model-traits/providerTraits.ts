import type { ModelTraits } from './modelTraitsSchema.js';

/**
 * Provider-level traits keyed by preset id. Only documented provider
 * behavior belongs here; a provider without an entry gets adapter defaults.
 */
export const PROVIDER_TRAITS: Readonly<Record<string, ModelTraits>> = {
  // https://docs.ollama.com/api/openai-compatibility — reasoning_effort "none" turns thinking off.
  ollama: {
    reasoningOffBody: { reasoning_effort: 'none' },
  },
  'ollama-cloud': {
    reasoningOffBody: { reasoning_effort: 'none' },
  },
  openrouter: {
    reasoningOffBody: { reasoning: { enabled: false } },
  },
  // Thinking endpoints reject tool_choice=required and some response_format types.
  deepseek: {
    supportsReasoning: true,
    supportsForcedToolChoice: false,
    supportsStructuredOutput: false,
    reasoningOffBody: { thinking: { type: 'disabled' } },
  },
  grok: {
    supportsTools: true,
    supportsReasoning: true,
  },
  xai: {
    supportsTools: true,
    supportsReasoning: true,
  },
  groq: {
    supportsTools: true,
  },
  mistral: {
    supportsTools: true,
  },
  together: {
    supportsTools: true,
  },
  fireworks: {
    supportsTools: true,
  },
};
