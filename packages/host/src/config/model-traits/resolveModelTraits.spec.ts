import { describe, expect, it } from 'vitest';

import { createHostLlmPorts } from '../createHostLlmPorts.js';
import {
  MODEL_FAMILY_TRAITS,
  PROVIDER_TRAITS,
  modelFamilyTraitsEntrySchema,
  modelTraitsSchema,
  resolveModelTraits,
} from './index.js';

async function requestBodyFor(input: {
  preset: string;
  baseUrl: string;
  model: string;
  reasoningEnabled: boolean;
  capabilities?: Parameters<typeof createHostLlmPorts>[0]['capabilities'];
}): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {};
  const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) => {
    body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: '{}' }, finish_reason: 'stop' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;
  const ports = createHostLlmPorts({
    type: 'openai-compatible',
    preset: input.preset,
    baseUrl: input.baseUrl,
    model: input.model,
    apiKey: 'test-key',
    fetchImpl,
    ...(input.capabilities ? { capabilities: input.capabilities } : {}),
  });
  for await (const _event of ports.runLlm.complete({
    messages: [{ role: 'user', content: 'ping' }],
    stream: false,
    reasoning: {
      enabled: input.reasoningEnabled,
      effort: 'low',
      includeInResponse: false,
    },
  })) {
    // drain
  }
  return body;
}

describe('resolveModelTraits', () => {
  it('returns the provider entry for a known preset', () => {
    expect(resolveModelTraits({ presetId: 'ollama', model: 'qwen3:8b' })).toEqual({
      reasoningOffBody: { reasoning_effort: 'none' },
    });
  });

  it('returns no traits for an unknown preset', () => {
    expect(resolveModelTraits({ presetId: 'not-a-preset', model: 'x' })).toEqual({});
    expect(resolveModelTraits({})).toEqual({});
  });

  it('applies matching model-family entries over provider traits', () => {
    const traits = resolveModelTraits({
      presetId: 'p',
      model: 'Family-Model:7b',
      providerTraits: {
        p: { supportsTools: true, supportsReasoning: false },
      },
      modelFamilyTraits: [
        {
          id: 'family',
          match: { modelIdPrefix: 'family-' },
          traits: { supportsReasoning: true },
        },
        {
          id: 'other',
          match: { modelIdIncludes: 'unrelated' },
          traits: { supportsTools: false },
        },
      ],
    });
    expect(traits).toEqual({ supportsTools: true, supportsReasoning: true });
  });

  it('keeps a provider reasoning-off body over a family one', () => {
    const traits = resolveModelTraits({
      presetId: 'p',
      model: 'family-model',
      providerTraits: { p: { reasoningOffBody: { reasoning_effort: 'none' } } },
      modelFamilyTraits: [
        {
          id: 'family',
          match: { modelIdPrefix: 'family-' },
          traits: { supportsReasoning: true, reasoningOffBody: { think: false } },
        },
      ],
    });
    expect(traits).toEqual({
      supportsReasoning: true,
      reasoningOffBody: { reasoning_effort: 'none' },
    });
  });

  it('gives Qwen models the chat-template thinking switch on a generic server', () => {
    expect(
      resolveModelTraits({ presetId: 'openai-compatible', model: 'qwen4-35b-a3b' }),
    ).toEqual({
      reasoningOffBody: { chat_template_kwargs: { enable_thinking: false } },
    });
    expect(
      resolveModelTraits({ presetId: 'openai-compatible', model: 'llama-3.3-70b' }),
    ).toEqual({});
  });

  it('rejects unknown trait keys', () => {
    expect(() =>
      resolveModelTraits({
        presetId: 'p',
        providerTraits: { p: { madeUp: true } as never },
      }),
    ).toThrow();
    expect(
      modelFamilyTraitsEntrySchema.safeParse({
        id: 'x',
        match: { modelIdPrefix: 'x' },
        traits: { madeUp: true },
      }).success,
    ).toBe(false);
  });

  it('ships tables that satisfy the schema', () => {
    for (const traits of Object.values(PROVIDER_TRAITS)) {
      expect(modelTraitsSchema.safeParse(traits).success).toBe(true);
    }
    for (const entry of MODEL_FAMILY_TRAITS) {
      expect(modelFamilyTraitsEntrySchema.safeParse(entry).success).toBe(true);
    }
  });
});

describe('createHostLlmPorts with model traits', () => {
  it('turns thinking off on a LAN Ollama server through the ollama preset', async () => {
    const body = await requestBodyFor({
      preset: 'ollama',
      baseUrl: 'http://192.168.0.252:11434/v1',
      model: 'my-qwen-64k:latest',
      reasoningEnabled: false,
    });
    expect(body.reasoning_effort).toBe('none');
  });

  it('turns thinking off for Qwen on a self-hosted OpenAI-compatible server', async () => {
    const off = await requestBodyFor({
      preset: 'openai-compatible',
      baseUrl: 'http://localhost:8080/v1',
      model: 'qwen4-35b-a3b',
      reasoningEnabled: false,
    });
    expect(off.chat_template_kwargs).toEqual({ enable_thinking: false });
    const on = await requestBodyFor({
      preset: 'openai-compatible',
      baseUrl: 'http://localhost:8080/v1',
      model: 'qwen4-35b-a3b',
      reasoningEnabled: true,
    });
    expect(on.chat_template_kwargs).toBeUndefined();
  });

  it('turns thinking off on Ollama Cloud', async () => {
    const body = await requestBodyFor({
      preset: 'ollama-cloud',
      baseUrl: 'https://ollama.com/v1',
      model: 'deepseek-v4.1-flash',
      reasoningEnabled: false,
    });
    expect(body.reasoning_effort).toBe('none');
  });

  it('does not send the reasoning-off fragment when reasoning is on', async () => {
    const body = await requestBodyFor({
      preset: 'ollama',
      baseUrl: 'http://localhost:11434/v1',
      model: 'qwen3:8b',
      reasoningEnabled: true,
    });
    expect(body.reasoning_effort).not.toBe('none');
  });

  it('keeps the deepseek and openrouter reasoning-off bodies', async () => {
    const deepseek = await requestBodyFor({
      preset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      reasoningEnabled: false,
    });
    expect(deepseek.thinking).toEqual({ type: 'disabled' });
    const openrouter = await requestBodyFor({
      preset: 'openrouter',
      baseUrl: 'https://openrouter.ai/api/v1',
      model: 'openai/gpt-4o-mini',
      reasoningEnabled: false,
    });
    expect(openrouter.reasoning).toEqual({ enabled: false });
  });

  it('lets user capabilities override provider traits', async () => {
    const body = await requestBodyFor({
      preset: 'ollama',
      baseUrl: 'http://localhost:11434/v1',
      model: 'qwen3:8b',
      reasoningEnabled: false,
      capabilities: { reasoningOffBody: { think: false } },
    });
    expect(body.think).toBe(false);
    expect(body.reasoning_effort).toBeUndefined();
  });

  it('keeps deepseek forced-tool and structured-output limits', () => {
    const ports = createHostLlmPorts({
      type: 'openai-compatible',
      preset: 'deepseek',
      model: 'deepseek-chat',
      apiKey: 'sk-test',
    });
    expect(ports.runLlm.capabilities.supportsForcedToolChoice).toBe(false);
    expect(ports.understandingLlm.capabilities.supportsStructuredOutput).toBe(false);
  });
});
