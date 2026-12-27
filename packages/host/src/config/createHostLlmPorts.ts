import {
  AnthropicLlmPort,
  EchoLlmPort,
  GeminiLlmPort,
  OpenAiCompatibleLlmPort,
  type LlmPort,
  type ModelCapabilities,
} from '@mitii/v8';

import {
  clampMaximumOutputTokensToContext,
  inferMaximumOutputTokensFromModelId,
  resolveEffectiveContextWindow,
} from './resolveEffectiveContextWindow.js';
import { resolveModelTraits } from './model-traits/index.js';
import {
  getProviderPreset,
  isHostProviderType,
  normalizeOllamaModelId,
  type HostProviderType,
} from './providerPresets.js';

export interface CreateHostLlmPortsInput {
  type?: string;
  preset?: string;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  capabilities?: Partial<
    Pick<
      ModelCapabilities,
      | 'contextWindowTokens'
      | 'maximumOutputTokens'
      | 'supportsTools'
      | 'supportsStructuredOutput'
      | 'supportsVision'
      | 'supportsReasoning'
      | 'supportsPromptCaching'
      | 'supportsForcedToolChoice'
      | 'reasoningOffBody'
    >
  >;
  fetchImpl?: typeof fetch;
}

export interface HostLlmPorts {
  understandingLlm: LlmPort;
  runLlm: LlmPort;
  providerLabel: string;
  type: HostProviderType;
}

/**
 * Compose run + understanding LlmPorts from host settings.
 * Secrets stay on the adapter config; V8 is not consulted for keys.
 */
export function createHostLlmPorts(
  input: CreateHostLlmPortsInput,
): HostLlmPorts {
  const preset = getProviderPreset(input.preset ?? input.type ?? 'echo');
  const requested = input.type ?? preset?.type ?? 'echo';
  const type: HostProviderType = isHostProviderType(requested)
    ? requested
    : (preset?.type ?? 'echo');
  const baseUrl = input.baseUrl?.trim() || preset?.baseUrl || '';
  const model =
    normalizeOllamaModelId(
      input.model.trim() || preset?.model || 'echo',
      baseUrl,
    ) ||
    preset?.model ||
    'echo';
  const presetCapabilities = resolveModelTraits({ presetId: preset?.id, model });
  // Hosts that omit the window must not silently inherit the adapter default
  // (32_768): infer it from the model family / provider like every other host.
  const contextWindowTokens =
    input.capabilities?.contextWindowTokens ??
    resolveEffectiveContextWindow(0, model, type);
  const inferredMaximumOutputTokens = inferMaximumOutputTokensFromModelId(model);
  const capabilities = {
    ...presetCapabilities,
    ...input.capabilities,
    contextWindowTokens,
    // Known provider hard limits stay explicit so request clamping honors them.
    // Models without a known limit keep the gateway's soft output default.
    ...(input.capabilities?.maximumOutputTokens
      ? {}
      : inferredMaximumOutputTokens
        ? {
            maximumOutputTokens: clampMaximumOutputTokensToContext(
              inferredMaximumOutputTokens,
              contextWindowTokens,
            ),
          }
        : {}),
  };
  const shared = {
    model,
    ...(input.apiKey ? { apiKey: input.apiKey } : {}),
    ...(input.fetchImpl ? { fetchImpl: input.fetchImpl } : {}),
  };

  if (type === 'anthropic') {
    const runLlm = new AnthropicLlmPort({
      ...shared,
      ...(baseUrl ? { baseUrl } : {}),
      capabilities: {
        supportsTools: true,
        ...capabilities,
      },
    });
    const understandingLlm = new AnthropicLlmPort({
      ...shared,
      ...(baseUrl ? { baseUrl } : {}),
      capabilities: {
        supportsTools: true,
        supportsStructuredOutput: true,
        ...capabilities,
      },
    });
    return {
      understandingLlm,
      runLlm,
      providerLabel: `anthropic:${model}`,
      type,
    };
  }

  if (type === 'gemini') {
    const runLlm = new GeminiLlmPort({
      ...shared,
      ...(baseUrl ? { baseUrl } : {}),
      capabilities: {
        supportsTools: true,
        ...capabilities,
      },
    });
    const understandingLlm = new GeminiLlmPort({
      ...shared,
      ...(baseUrl ? { baseUrl } : {}),
      capabilities: {
        supportsTools: true,
        supportsStructuredOutput: true,
        ...capabilities,
      },
    });
    return {
      understandingLlm,
      runLlm,
      providerLabel: `gemini:${model}`,
      type,
    };
  }

  if (type === 'openai-compatible') {
    const openaiShared = {
      ...shared,
      ...(baseUrl ? { baseUrl } : {}),
      ...(preset?.authHeader ? { authHeader: preset.authHeader } : {}),
      ...(preset?.chatCompletionsPath
        ? { chatCompletionsPath: preset.chatCompletionsPath }
        : {}),
    };
    const runLlm = new OpenAiCompatibleLlmPort({
      ...openaiShared,
      capabilities: {
        supportsTools: true,
        supportsPromptCaching: true,
        ...capabilities,
      },
    });
    const understandingLlm = new OpenAiCompatibleLlmPort({
      ...openaiShared,
      capabilities: {
        supportsTools: true,
        supportsStructuredOutput: true,
        supportsPromptCaching: true,
        ...capabilities,
      },
    });
    return {
      understandingLlm,
      runLlm,
      providerLabel: `openai-compatible:${model}`,
      type,
    };
  }

  const echo = new EchoLlmPort({ modelId: model });
  return {
    understandingLlm: echo,
    runLlm: echo,
    providerLabel: 'echo',
    type: 'echo',
  };
}
