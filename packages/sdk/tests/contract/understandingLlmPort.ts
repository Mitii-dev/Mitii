import type {
  LlmPort,
  ModelCapabilities,
  ModelEvent,
  ModelRequest,
} from '@mitii/v8';

export class UnderstandingLlmPort implements LlmPort {
  readonly id = 'sdk-understanding';
  readonly capabilities: ModelCapabilities = {
    modelId: 'test/understanding',
    supportsStreaming: true,
    supportsTools: false,
    supportsParallelToolCalls: false,
    supportsVision: false,
    supportsStructuredOutput: true,
    supportsReasoning: false,
    supportsPromptCaching: false,
    supportsEmbeddings: false,
    contextWindowTokens: 8_192,
    maximumOutputTokens: 1_000,
  };

  constructor(private readonly response: Record<string, unknown>) {}

  async *complete(_request: ModelRequest): AsyncIterable<ModelEvent> {
    yield {
      type: 'content_delta',
      content: JSON.stringify(this.response),
    };
    yield { type: 'completed', finishReason: 'stop' };
  }
}
