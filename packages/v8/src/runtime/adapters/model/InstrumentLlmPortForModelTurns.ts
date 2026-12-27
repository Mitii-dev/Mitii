/**
 * Wrap an LlmPort so each complete() emits a host `model_turn` with provider
 * usage. Plan-mode discovery/draft calls never enter the turn loop — without
 * this, Desktop TokenMeter stays at 0 for the whole plan soak.
 */

import type {
  LlmPort,
  ModelEvent,
  ModelTokenUsage,
} from "../../../modules/model-gateway";
import { pushRuntimeProgressEvents } from "../../helpers/events/PushRuntimeProgressEvents";
import { pushRuntimeModelTurnEvent } from "../../helpers/events/PushRuntimeModelEvents";
import type { RuntimeEventSink } from "../../helpers/events/RuntimeEventChannel";
import { estimatePlanningPromptBudget } from "../../helpers/usage/estimatePlanningPromptBudget";
import type { RuntimeModelUsage } from "../../ports/RuntimeModelPort";

export type InstrumentLlmPortForModelTurnsOptions = {
  sink: RuntimeEventSink;
  /** Run id at emit time (may be provisional at wrap). */
  getRunId: () => string;
  /** Shared monotonic turn index across instrumented ports. */
  nextTurnIndex?: () => number;
  /** Optional accumulator for RuntimeRunResult usage sketch. */
  onUsage?: (usage: RuntimeModelUsage) => void;
  /** Context window used when planning calls emit a prompt budget. */
  contextWindowTokens?: number;
};

export function instrumentLlmPortForModelTurns(
  llm: LlmPort,
  options: InstrumentLlmPortForModelTurnsOptions,
): LlmPort {
  let localTurn = 0;
  const nextTurn =
    options.nextTurnIndex ??
    (() => {
      localTurn += 1;
      return localTurn;
    });

  return {
    id: llm.id,
    capabilities: llm.capabilities,
    complete(request, completeOptions) {
      const windowTokens =
        options.contextWindowTokens ??
        llm.capabilities.contextWindowTokens ??
        250_000;
      pushRuntimeProgressEvents(options.sink, {
        runId: options.getRunId(),
        at: new Date().toISOString(),
        phase: "prompt_ready",
        promptBudget: estimatePlanningPromptBudget(request, windowTokens),
        promptStatus: "complete",
      });
      const inner = llm.complete(request, completeOptions);
      return emitModelTurnsFromStream(inner, {
        sink: options.sink,
        getRunId: options.getRunId,
        messageCount: request.messages.length,
        nextTurnIndex: nextTurn,
        onUsage: options.onUsage,
      });
    },
    ...(llm.countTokens
      ? {
          countTokens: (text: string, context?: Parameters<
            NonNullable<LlmPort["countTokens"]>
          >[1]) => llm.countTokens!(text, context),
        }
      : {}),
  };
}

async function* emitModelTurnsFromStream(
  events: AsyncIterable<ModelEvent>,
  options: {
    sink: RuntimeEventSink;
    getRunId: () => string;
    nextTurnIndex: () => number;
    onUsage?: (usage: RuntimeModelUsage) => void;
    messageCount: number;
  },
): AsyncGenerator<ModelEvent> {
  let usage: RuntimeModelUsage | undefined;
  let finishReason: string | undefined;
  let emitted = false;

  for await (const event of events) {
    yield event;
    if (event.type === "usage" && event.usage) {
      usage = keepLatestUsage(usage, toRuntimeUsage(event.usage));
      continue;
    }
    if (event.type === "completed") {
      finishReason = event.finishReason;
      if (event.usage) {
        usage = keepLatestUsage(usage, toRuntimeUsage(event.usage));
      }
      pushTurn(options, usage, finishReason);
      emitted = true;
      usage = undefined;
      finishReason = undefined;
    }
  }

  // Some adapters end the stream without a completed event but with usage.
  if (!emitted && usage) {
    pushTurn(options, usage, finishReason);
  }
}

function pushTurn(
  options: {
    sink: RuntimeEventSink;
    getRunId: () => string;
    nextTurnIndex: () => number;
    onUsage?: (usage: RuntimeModelUsage) => void;
    messageCount: number;
  },
  usage: RuntimeModelUsage | undefined,
  finishReason: string | undefined,
): void {
  const turnIndex = options.nextTurnIndex();
  pushRuntimeModelTurnEvent(options.sink, {
    runId: options.getRunId(),
    turnIndex,
    messageCount: options.messageCount,
    ...(usage ? { usage } : {}),
    ...(finishReason ? { finishReason } : {}),
  });
  if (usage) options.onUsage?.(usage);
}

function toRuntimeUsage(usage: ModelTokenUsage): RuntimeModelUsage {
  return {
    ...(typeof usage.inputTokens === "number"
      ? { inputTokens: usage.inputTokens }
      : {}),
    ...(typeof usage.outputTokens === "number"
      ? { outputTokens: usage.outputTokens }
      : {}),
    ...(typeof usage.cacheHitTokens === "number"
      ? { cacheHitTokens: usage.cacheHitTokens }
      : {}),
    ...(typeof usage.cacheMissTokens === "number"
      ? { cacheMissTokens: usage.cacheMissTokens }
      : {}),
  };
}

/** Provider usage events are snapshots of the same call, so keep the latest. */
function keepLatestUsage(
  prior: RuntimeModelUsage | undefined,
  next: RuntimeModelUsage,
): RuntimeModelUsage {
  if (!prior) return next;
  return {
    inputTokens: next.inputTokens ?? prior.inputTokens,
    outputTokens: next.outputTokens ?? prior.outputTokens,
    cacheHitTokens: next.cacheHitTokens ?? prior.cacheHitTokens,
    cacheMissTokens: next.cacheMissTokens ?? prior.cacheMissTokens,
  };
}
