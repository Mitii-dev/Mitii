import {
  MODEL_GATEWAY_DEFAULTS,
  MODEL_GATEWAY_IDS,
  OPENAI_COMPATIBLE_DEFAULTS,
} from "../constants";
import { ModelCapabilityResolver } from "../ModelCapabilityResolver";
import { modelRequestSchema } from "../contracts/schema";
import type {
  LlmPort,
  ModelCallContext,
  ModelCapabilities,
  ModelError,
  ModelEvent,
  ModelRequest,
  ModelToolCallDelta,
  ResolveModelCapabilitiesInput,
} from "../contracts";
import {
  approximateTokenCount,
  cancelledEvent,
  completeWithHttpRetry,
  defaultSleep,
  mapHttpStatusError,
  normalizeNonNegativeInteger,
  normalizePositiveInteger,
} from "../helpers/http";
import {
  mapEffortToSupported,
  parseReasoningEffortRejection,
} from "../helpers/reasoningEffort";
import {
  PLAN_DRAFT_OUTPUT_ALLOWANCE,
  requestedOutputTokens,
} from "../helpers/draftOutputBudget";
import {
  formatOpenAiMessage,
  mapOpenAiFinishReason,
  mapOpenAiUsage,
  parseOpenAiSseLine,
  projectOpenAiCompatibleMessages,
} from "../helpers/openAiCompatibleWire";
import type {
  OpenAiChatCompletionResponse,
} from "../helpers/openAiCompatibleWire";

export { projectOpenAiCompatibleMessages };

export type OpenAiCompatibleAuthHeader =
  | "authorization"
  | "api-key"
  | "x-api-key";

export interface OpenAiCompatibleLlmPortConfig {
  baseUrl?: string;
  model: string;
  apiKey?: string;
  providerId?: string;
  authHeader?: OpenAiCompatibleAuthHeader;
  chatCompletionsPath?: string;
  queryParams?: Readonly<Record<string, string>>;
  defaultHeaders?: Readonly<Record<string, string>>;
  capabilities?: Partial<
    Omit<ResolveModelCapabilitiesInput, "modelId" | "contextWindowTokens">
  > & {
    contextWindowTokens?: number;
  };
  fetchImpl?: typeof fetch;
  /**
   * Extra attempts after the first failure for retryable provider errors
   * (429 / 5xx / network). Defaults to 2 (3 total attempts).
   */
  maxRetries?: number;
  /** Initial backoff delay in ms. Doubled after each retry. Defaults to 250. */
  initialBackoffMs?: number;
  /** Cap for exponential backoff in ms. Defaults to 8_000. */
  maxBackoffMs?: number;
  /**
   * Per-request provider HTTP wall clock (ms). Defaults to
   * MODEL_GATEWAY_DEFAULTS.REQUEST_TIMEOUT_MS / MITII_LLM_REQUEST_TIMEOUT_MS.
   * Pass 0 to disable.
   */
  requestTimeoutMs?: number;
  /** Test seam for backoff waits. Defaults to setTimeout. */
  sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
}


/**
 * OpenAI-compatible chat-completions adapter implementing LlmPort.
 *
 * Works with OpenAI, Ollama, vLLM, OpenRouter, DeepSeek, Azure-style
 * deployments (via authHeader + path overrides), and similar endpoints.
 */
export class OpenAiCompatibleLlmPort implements LlmPort {
  public readonly id: string;
  public readonly capabilities: ModelCapabilities;

  private readonly config: Required<
    Pick<
      OpenAiCompatibleLlmPortConfig,
      "baseUrl" | "model" | "authHeader" | "chatCompletionsPath"
    >
  > &
    OpenAiCompatibleLlmPortConfig;

  private readonly fetchImpl: typeof fetch;
  /** Levels the provider reported it accepts (learned from a 400). */
  private supportedEfforts: string[] | undefined;
  /** Provider rejected `reasoning_effort` outright. */
  private omitReasoningEffort = false;
  private readonly maxRetries: number;
  private readonly initialBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly requestTimeoutMs: number | undefined;
  /**
   * True when the host or a model-family limit set maximumOutputTokens.
   * An unset value is the soft default of 25% of the context window.
   */
  private readonly outputLimitExplicit: boolean;
  private readonly sleepImpl: (
    ms: number,
    signal?: AbortSignal,
  ) => Promise<void>;

  constructor(config: OpenAiCompatibleLlmPortConfig) {
    this.config = {
      ...config,
      baseUrl:
        config.baseUrl ?? OPENAI_COMPATIBLE_DEFAULTS.BASE_URL,
      model: config.model,
      authHeader:
        config.authHeader ?? OPENAI_COMPATIBLE_DEFAULTS.AUTH_HEADER,
      chatCompletionsPath:
        config.chatCompletionsPath ??
        OPENAI_COMPATIBLE_DEFAULTS.CHAT_COMPLETIONS_PATH,
    };

    this.id =
      config.providerId ?? MODEL_GATEWAY_IDS.OPENAI_COMPATIBLE_PORT;
    this.fetchImpl = config.fetchImpl ?? fetch;
    this.maxRetries = normalizeNonNegativeInteger(
      config.maxRetries,
      OPENAI_COMPATIBLE_DEFAULTS.MAX_RETRIES,
    );
    this.initialBackoffMs = normalizePositiveInteger(
      config.initialBackoffMs,
      OPENAI_COMPATIBLE_DEFAULTS.INITIAL_BACKOFF_MS,
    );
    this.maxBackoffMs = normalizePositiveInteger(
      config.maxBackoffMs,
      OPENAI_COMPATIBLE_DEFAULTS.MAX_BACKOFF_MS,
    );
    this.requestTimeoutMs =
      typeof config.requestTimeoutMs === "number"
        ? config.requestTimeoutMs
        : undefined;
    this.sleepImpl = config.sleepImpl ?? defaultSleep;

    this.outputLimitExplicit =
      typeof config.capabilities?.maximumOutputTokens === "number" &&
      config.capabilities.maximumOutputTokens > 0;

    this.capabilities = new ModelCapabilityResolver().resolve({
      modelId: config.model,
      contextWindowTokens:
        config.capabilities?.contextWindowTokens ??
        OPENAI_COMPATIBLE_DEFAULTS.CONTEXT_WINDOW_TOKENS,
      supportsStreaming:
        config.capabilities?.supportsStreaming ?? true,
      supportsTools: config.capabilities?.supportsTools ?? true,
      supportsParallelToolCalls:
        config.capabilities?.supportsParallelToolCalls ?? false,
      supportsStructuredOutput:
        config.capabilities?.supportsStructuredOutput ?? false,
      supportsVision: config.capabilities?.supportsVision ?? false,
      supportsReasoning:
        config.capabilities?.supportsReasoning ?? false,
      supportsPromptCaching:
        config.capabilities?.supportsPromptCaching ?? true,
      supportsEmbeddings:
        config.capabilities?.supportsEmbeddings ?? false,
      supportsForcedToolChoice:
        config.capabilities?.supportsForcedToolChoice ??
        MODEL_GATEWAY_DEFAULTS.SUPPORTS_FORCED_TOOL_CHOICE,
      ...(config.capabilities?.reasoningOffBody
        ? { reasoningOffBody: config.capabilities.reasoningOffBody }
        : {}),
      ...(config.capabilities?.agenticTier
        ? { agenticTier: config.capabilities.agenticTier }
        : {}),
      ...(config.capabilities?.maximumOutputTokens
        ? { maximumOutputTokens: config.capabilities.maximumOutputTokens }
        : {}),
    });
  }

  public async *complete(
    request: ModelRequest,
    context?: ModelCallContext,
  ): AsyncIterable<ModelEvent> {
    if (context?.abortSignal?.aborted) {
      yield cancelledEvent("Request was aborted before completion.");
      return;
    }

    const normalized = modelRequestSchema.parse(request);
    // A provider that rejects `reasoning_effort` is asked again once, with the
    // level mapped to what it supports (or without the field).
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let relearned = false;
      for await (const event of this.completeOnce(normalized, context)) {
        if (
          attempt === 0 &&
          event.type === "failed" &&
          this.learnEffortFromRejection(event.error.message)
        ) {
          relearned = true;
          break;
        }
        yield event;
      }
      if (!relearned) return;
    }
  }

  private learnEffortFromRejection(message: string | undefined): boolean {
    const decision = parseReasoningEffortRejection(message);
    if (!decision) return false;
    if (decision.kind === "levels") {
      this.supportedEfforts = decision.levels;
      this.omitReasoningEffort = false;
    } else {
      this.omitReasoningEffort = true;
    }
    return true;
  }

  private async *completeOnce(
    normalized: ModelRequest,
    context?: ModelCallContext,
  ): AsyncIterable<ModelEvent> {
    const stream = normalized.stream !== false;

    yield* completeWithHttpRetry({
      url: this.buildUrl(),
      headers: this.buildHeaders(),
      body: JSON.stringify(this.buildBody(normalized, stream)),
      stream,
      abortSignal: context?.abortSignal,
      requestTimeoutMs: this.requestTimeoutMs,
      fetchImpl: this.fetchImpl,
      maxRetries: this.maxRetries,
      initialBackoffMs: this.initialBackoffMs,
      maxBackoffMs: this.maxBackoffMs,
      sleepImpl: this.sleepImpl,
      mapHttpError: (status, text, headers) =>
        this.mapHttpError(status, text, headers),
      yieldNonStreaming: (response) => this.yieldNonStreaming(response),
      yieldStreaming: (responseBody) => this.yieldStreaming(responseBody),
    });
  }

  public async countTokens(text: string): Promise<number> {
    return approximateTokenCount(text);
  }

  private buildUrl(): string {
    const root = this.config.baseUrl.replace(/\/$/, "");
    const path = this.config.chatCompletionsPath.replace(/^\//, "");
    const url = new URL(`${root}/${path}`);

    for (const [key, value] of Object.entries(
      this.config.queryParams ?? {},
    )) {
      if (value) {
        url.searchParams.set(key, value);
      }
    }

    return url.toString();
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...(this.config.defaultHeaders ?? {}),
    };

    if (!this.config.apiKey) {
      return headers;
    }

    if (this.config.authHeader === "api-key") {
      headers["api-key"] = this.config.apiKey;
    } else if (this.config.authHeader === "x-api-key") {
      headers["x-api-key"] = this.config.apiKey;
    } else {
      headers.Authorization = `Bearer ${this.config.apiKey}`;
    }

    return headers;
  }

  private assignReasoningEffort(
    body: Record<string, unknown>,
    requested: string,
  ): void {
    if (this.omitReasoningEffort) return;
    const level = this.supportedEfforts
      ? mapEffortToSupported(requested, this.supportedEfforts)
      : requested;
    if (level) body.reasoning_effort = level;
  }

  /**
   * Output limit sent as max_tokens.
   *
   * An explicit provider limit is a hard ceiling. When the capability is only
   * the soft default (25% of the window), a plan-draft request of at most
   * the draft allowance may exceed that default, within the context left after
   * the prompt. Larger requests keep the soft default.
   */
  private resolveMaxTokens(request: ModelRequest): number {
    const requested = requestedOutputTokens(request);
    const capability = this.capabilities.maximumOutputTokens;
    const clamped = Math.min(requested, capability);
    const planDraftAllowance = PLAN_DRAFT_OUTPUT_ALLOWANCE;
    if (
      this.outputLimitExplicit ||
      requested <= capability ||
      requested > planDraftAllowance
    ) {
      // Never send more than the advertised provider max — leftover-context
      // clamping can otherwise overshoot and get a 400 from Ollama/DeepSeek.
      return clamped;
    }

    const promptText = JSON.stringify({
      messages: request.messages,
      tools: request.tools ?? [],
      responseFormat: request.responseFormat ?? null,
    });
    const inputTokens = approximateTokenCount(promptText);
    const reserve = 256;
    const remaining = Math.max(
      1,
      this.capabilities.contextWindowTokens - inputTokens - reserve,
    );
    return Math.max(
      1,
      Math.min(
        requested,
        planDraftAllowance,
        remaining,
        this.capabilities.contextWindowTokens,
      ),
    );
  }

  private buildBody(
    request: ModelRequest,
    stream: boolean,
  ): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: request.model ?? this.config.model,
      messages: projectOpenAiCompatibleMessages(request.messages).map(
        (message) => formatOpenAiMessage(message),
      ),
      temperature:
        request.temperature ?? MODEL_GATEWAY_DEFAULTS.TEMPERATURE,
      stream,
    };

    // OpenAI-compatible streaming omits usage unless include_usage is set.
    if (stream) {
      body.stream_options = { include_usage: true };
    }

    if (request.maximumOutputTokens !== undefined) {
      body.max_tokens = this.resolveMaxTokens(request);
    }

    if (
      this.capabilities.supportsTools &&
      request.tools &&
      request.tools.length > 0
    ) {
      body.tools = request.tools.map((tool) => ({
        type: "function",
        function: {
          name: tool.name,
          description: tool.description,
          parameters: tool.inputSchema,
        },
      }));
      const requestedChoice = request.toolChoice ?? "auto";
      const reasoningActive = request.reasoning?.enabled === true;
      const allowForced =
        this.capabilities.supportsForcedToolChoice !== false && !reasoningActive;
      body.tool_choice =
        requestedChoice === "required" && !allowForced
          ? "auto"
          : requestedChoice;
    }

    if (request.responseFormat && this.capabilities.supportsStructuredOutput) {
      if (request.responseFormat.type === "json_object") {
        body.response_format = { type: "json_object" };
      } else if (request.responseFormat.type === "json_schema") {
        body.response_format = {
          type: "json_schema",
          json_schema: {
            name: request.responseFormat.name,
            schema: request.responseFormat.schema,
            strict: request.responseFormat.strict,
          },
        };
      }
    }

    if (request.reasoning?.enabled) {
      body.include_reasoning = true;
      if (request.reasoning.effort !== "none") {
        this.assignReasoningEffort(body, request.reasoning.effort);
      }
    } else if (
      request.reasoning?.enabled === false &&
      this.capabilities.reasoningOffBody
    ) {
      Object.assign(body, this.capabilities.reasoningOffBody);
    }

    return body;
  }


  private async *yieldNonStreaming(
    response: Response,
  ): AsyncIterable<ModelEvent> {
    const json =
      (await response.json()) as OpenAiChatCompletionResponse;
    const choice = json.choices?.[0];
    const message = choice?.message;

    if (message?.content) {
      yield { type: "content_delta", content: message.content };
    }

    const reasoning =
      message?.reasoning ?? message?.reasoning_content;

    if (reasoning) {
      yield { type: "reasoning_delta", reasoning };
    }

    if (message?.tool_calls) {
      const toolCalls: ModelToolCallDelta[] = message.tool_calls.map(
        (toolCall, index) => ({
          index,
          id: toolCall.id,
          name: toolCall.function?.name,
          arguments: toolCall.function?.arguments,
        }),
      );

      yield { type: "tool_call_delta", toolCalls };
    }

    const usage = mapOpenAiUsage(json.usage);

    if (usage) {
      yield { type: "usage", usage };
    }

    yield {
      type: "completed",
      finishReason: mapOpenAiFinishReason(choice?.finish_reason),
      ...(usage ? { usage } : {}),
    };
  }

  private async *yieldStreaming(
    body: ReadableStream<Uint8Array>,
  ): AsyncIterable<ModelEvent> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let sawTerminal = false;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          for (const event of parseOpenAiSseLine(line)) {
            if (
              event.type === "completed" ||
              event.type === "failed" ||
              event.type === "cancelled"
            ) {
              if (sawTerminal) {
                continue;
              }
              sawTerminal = true;
            }
            yield event;
          }
        }
      }

      if (buffer.trim()) {
        for (const event of parseOpenAiSseLine(buffer)) {
          if (
            event.type === "completed" ||
            event.type === "failed" ||
            event.type === "cancelled"
          ) {
            if (sawTerminal) {
              continue;
            }
            sawTerminal = true;
          }
          yield event;
        }
      }

      if (!sawTerminal) {
        yield { type: "completed", finishReason: "stop" };
      }
    } finally {
      reader.releaseLock();
    }
  }


  private mapHttpError(
    status: number,
    body: string,
    headers?: Headers,
  ): ModelError {
    return mapHttpStatusError({
      status,
      body,
      headers,
      modelId: this.config.model,
    });
  }
}
