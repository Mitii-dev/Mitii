import type { OpenAiCompatibleAuthHeader } from '@mitii/sdk';
import type { ModelCapabilities } from '@mitii/v8';

/**
 * UI / config preset id. `type` selects the host-constructed LlmPort adapter.
 * Secrets never live in presets.
 */
export type HostProviderType =
  | 'echo'
  | 'openai-compatible'
  | 'anthropic'
  | 'gemini';

export type ProviderPresetId =
  | 'echo'
  | 'ollama'
  | 'ollama-cloud'
  | 'lm-studio'
  | 'openai'
  | 'openrouter'
  | 'deepseek'
  | 'grok'
  | 'xai'
  | 'groq'
  | 'mistral'
  | 'together'
  | 'fireworks'
  | 'azure-openai'
  | 'openai-compatible'
  | 'anthropic'
  | 'gemini';

export interface ProviderPreset {
  id: ProviderPresetId;
  /** Persisted mitii.provider.type / CLI provider field. */
  type: HostProviderType;
  label: string;
  baseUrl: string;
  model: string;
  models?: readonly string[];
  requiresApiKey: boolean;
  authHeader?: OpenAiCompatibleAuthHeader;
  chatCompletionsPath?: string;
  notes?: string;
  /**
   * Default model capabilities for this preset. Host merges these under
   * user/profile overrides so V8 stays provider-agnostic.
   */
  defaultCapabilities?: Partial<
    Pick<
      ModelCapabilities,
      | 'supportsStructuredOutput'
      | 'supportsReasoning'
      | 'supportsForcedToolChoice'
      | 'reasoningOffBody'
      | 'supportsPromptCaching'
      | 'supportsTools'
    >
  >;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: 'echo',
    type: 'echo',
    label: 'Echo (local stub)',
    baseUrl: '',
    model: 'echo',
    requiresApiKey: false,
    notes: 'Offline deterministic stub for smoke tests.',
  },
  {
    id: 'ollama',
    type: 'openai-compatible',
    label: 'Ollama (local)',
    baseUrl: 'http://localhost:11434/v1',
    model: '',
    requiresApiKey: false,
    notes: 'Pick a model after Test connection lists /v1/models.',
  },
  {
    id: 'ollama-cloud',
    type: 'openai-compatible',
    label: 'Ollama Cloud',
    baseUrl: 'https://ollama.com/v1',
    model: '',
    requiresApiKey: true,
    notes:
      'Cloud models at ollama.com. Set an API key, then Test connection to list models.',
  },
  {
    id: 'lm-studio',
    type: 'openai-compatible',
    label: 'LM Studio (local)',
    baseUrl: 'http://localhost:1234/v1',
    model: '',
    requiresApiKey: false,
    notes: 'Pick a model after Test connection lists /v1/models.',
  },
  {
    id: 'openai',
    type: 'openai-compatible',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1', 'o4-mini'],
    requiresApiKey: true,
  },
  {
    id: 'openrouter',
    type: 'openai-compatible',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    models: [
      'openai/gpt-4o-mini',
      'anthropic/claude-sonnet-4',
      'google/gemini-2.5-flash',
    ],
    requiresApiKey: true,
    notes: 'Route Claude, Gemini, and other vendors through one OpenAI-compatible key.',
    defaultCapabilities: {
      reasoningOffBody: { reasoning: { enabled: false } },
    },
  },
  {
    id: 'deepseek',
    type: 'openai-compatible',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    requiresApiKey: true,
    notes:
      'Thinking/reasoner endpoints reject tool_choice=required and some response_format types; Mitii disables forced tools and structured output for this preset.',
    defaultCapabilities: {
      supportsReasoning: true,
      supportsForcedToolChoice: false,
      supportsStructuredOutput: false,
      reasoningOffBody: { thinking: { type: 'disabled' } },
    },
  },
  {
    id: 'grok',
    type: 'openai-compatible',
    label: 'xAI Grok',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-4',
    models: ['grok-4', 'grok-4.7', 'grok-3', 'grok-3-mini', 'grok-2-latest'],
    requiresApiKey: true,
    notes:
      'OpenAI-compatible xAI Chat Completions (console.x.ai). Prefer Responses API features later if Mitii adds a native xAI adapter.',
    defaultCapabilities: {
      supportsTools: true,
      supportsReasoning: true,
    },
  },
  {
    id: 'xai',
    type: 'openai-compatible',
    label: 'xAI (Grok)',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-4',
    models: ['grok-4', 'grok-4.7', 'grok-3', 'grok-3-mini'],
    requiresApiKey: true,
    notes: 'Alias of the grok preset — same https://api.x.ai/v1 endpoint.',
    defaultCapabilities: {
      supportsTools: true,
      supportsReasoning: true,
    },
  },
  {
    id: 'groq',
    type: 'openai-compatible',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    models: [
      'llama-3.3-70b-versatile',
      'llama-3.1-8b-instant',
      'openai/gpt-oss-120b',
    ],
    requiresApiKey: true,
    notes: 'Fast OpenAI-compatible inference (console.groq.com).',
    defaultCapabilities: {
      supportsTools: true,
    },
  },
  {
    id: 'mistral',
    type: 'openai-compatible',
    label: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-large-latest',
    models: [
      'mistral-large-latest',
      'mistral-small-latest',
      'codestral-latest',
      'devstral-latest',
    ],
    requiresApiKey: true,
    notes: 'OpenAI-compatible Mistral API (console.mistral.ai).',
    defaultCapabilities: {
      supportsTools: true,
    },
  },
  {
    id: 'together',
    type: 'openai-compatible',
    label: 'Together AI',
    baseUrl: 'https://api.together.xyz/v1',
    model: 'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo',
    models: [
      'meta-llama/Meta-Llama-3.1-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-Coder-32B-Instruct',
    ],
    requiresApiKey: true,
    notes: 'Open models via Together’s OpenAI-compatible API.',
    defaultCapabilities: {
      supportsTools: true,
    },
  },
  {
    id: 'fireworks',
    type: 'openai-compatible',
    label: 'Fireworks',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    model: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    models: [
      'accounts/fireworks/models/llama-v3p3-70b-instruct',
      'accounts/fireworks/models/qwen2p5-coder-32b-instruct',
    ],
    requiresApiKey: true,
    notes: 'OpenAI-compatible Fireworks inference API.',
    defaultCapabilities: {
      supportsTools: true,
    },
  },
  {
    id: 'azure-openai',
    type: 'openai-compatible',
    label: 'Azure OpenAI',
    baseUrl:
      'https://YOUR_RESOURCE.openai.azure.com/openai/deployments/YOUR_DEPLOYMENT',
    model: 'gpt-4o-mini',
    requiresApiKey: true,
    authHeader: 'api-key',
    chatCompletionsPath: 'chat/completions?api-version=2024-06-01',
    notes: 'Replace resource/deployment in base URL; uses api-key auth.',
  },
  {
    id: 'openai-compatible',
    type: 'openai-compatible',
    label: 'Custom OpenAI-compatible',
    baseUrl: 'http://localhost:11434/v1',
    model: '',
    requiresApiKey: false,
    notes: 'Any OpenAI-compatible /v1 chat completions endpoint. Pick a model after Test connection.',
  },
  {
    id: 'anthropic',
    type: 'anthropic',
    label: 'Anthropic (Claude)',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-5',
    models: [
      'claude-sonnet-4-5',
      'claude-opus-4-1',
      'claude-haiku-4-5',
    ],
    requiresApiKey: true,
    notes: 'Native Anthropic Messages API. API key from console.anthropic.com.',
  },
  {
    id: 'gemini',
    type: 'gemini',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    model: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    requiresApiKey: true,
    notes: 'Native Gemini generateContent API. API key from Google AI Studio.',
  },
] as const;

export function getProviderPreset(
  idOrType: string,
): ProviderPreset | undefined {
  return (
    PROVIDER_PRESETS.find((p) => p.id === idOrType) ??
    PROVIDER_PRESETS.find((p) => p.type === idOrType)
  );
}

export function isHostProviderType(value: string): value is HostProviderType {
  return (
    value === 'echo' ||
    value === 'openai-compatible' ||
    value === 'anthropic' ||
    value === 'gemini'
  );
}

export function isOllamaBaseUrl(baseUrl?: string): boolean {
  if (!baseUrl?.trim()) return false;
  try {
    const url = new URL(baseUrl);
    if (url.hostname.toLowerCase().includes('ollama')) return true;
    return url.port === '11434';
  } catch {
    return /11434|\bollama\b/i.test(baseUrl);
  }
}

/** True when the OpenAI-compatible root is hosted Ollama Cloud (ollama.com). */
export function isOllamaCloudBaseUrl(baseUrl?: string): boolean {
  if (!baseUrl?.trim()) return false;
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === 'ollama.com' || host.endsWith('.ollama.com');
  } catch {
    return /(?:^|\/\/)(?:[\w-]+\.)?ollama\.com\b/i.test(baseUrl);
  }
}

/**
 * Map catalog / UI model ids to the chat tag Ollama actually accepts.
 *
 * Cloud lists sometimes expose size tags (`qwen3.5:397b`) while chat requires
 * the cloud alias (`qwen3.5:cloud` or `name:SIZE-cloud`). Local Ollama can
 * proxy the same cloud aliases when configured with an API key.
 */
export function normalizeOllamaModelId(
  model: string,
  baseUrl?: string,
): string {
  const trimmed = model.trim();
  if (!trimmed) return trimmed;
  if (!isOllamaBaseUrl(baseUrl) && !isOllamaCloudBaseUrl(baseUrl)) {
    return trimmed;
  }

  if (/:cloud$/i.test(trimmed) || /:\d+b-cloud$/i.test(trimmed)) {
    return trimmed;
  }

  const knownAliases: Record<string, string> = {
    'qwen3.5:397b': 'qwen3.5:cloud',
    'qwen3.5:397b-a17b': 'qwen3.5:cloud',
  };
  const alias = knownAliases[trimmed.toLowerCase()];
  if (alias) return alias;

  // On ollama.com, bare size tags are not chat-callable — prefer :SIZE-cloud.
  if (isOllamaCloudBaseUrl(baseUrl)) {
    const sized = trimmed.match(/^([a-z0-9._/-]+):(\d+b)$/i);
    if (sized) return `${sized[1]}:${sized[2]}-cloud`;
  }

  return trimmed;
}

export function isLocalBaseUrl(baseUrl?: string): boolean {
  if (!baseUrl?.trim()) return false;
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host === 'host.docker.internal' ||
      host.endsWith('.local') ||
      host.endsWith('.localhost')
    ) {
      return true;
    }
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    return false;
  } catch {
    return /localhost|127\.0\.0\.1|0\.0\.0\.0|host\.docker\.internal|\.local\b/i.test(
      baseUrl,
    );
  }
}
