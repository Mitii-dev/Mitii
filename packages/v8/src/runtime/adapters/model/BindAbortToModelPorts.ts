import type { LlmPort, ModelEvent } from "../../../modules/model-gateway";
import { completeWithAbort } from "../../helpers/turn/CompleteWithAbort";
import type { RuntimeModelPort } from "../../ports/RuntimeModelPort";

/** Forward the run abort signal into planning/discovery LLM streams. */
export function bindAbortToLlmPort(
  llm: LlmPort,
  signal: AbortSignal,
): LlmPort {
  return {
    id: llm.id,
    capabilities: llm.capabilities,
    complete(request, completeOptions) {
      return abortAwareStream(
        llm.complete(request, {
          ...completeOptions,
          abortSignal: completeOptions?.abortSignal ?? signal,
        }),
        signal,
      );
    },
    ...(llm.countTokens
      ? {
          countTokens: (
            text: string,
            context?: Parameters<NonNullable<LlmPort["countTokens"]>>[1],
          ) => llm.countTokens!(text, context),
        }
      : {}),
  };
}

/** Forward the run abort signal into turn-loop model calls. */
export function bindAbortToModelPort(
  model: RuntimeModelPort,
  signal: AbortSignal,
): RuntimeModelPort {
  return {
    complete(request, completeOptions) {
      return completeWithAbort(
        signal,
        model.complete(request, {
          ...completeOptions,
          abortSignal: completeOptions?.abortSignal ?? signal,
        }),
      );
    },
  };
}

async function* abortAwareStream(
  events: AsyncIterable<ModelEvent>,
  signal: AbortSignal,
): AsyncGenerator<ModelEvent> {
  if (signal.aborted) {
    throw abortError();
  }
  const iterator = events[Symbol.asyncIterator]();
  try {
    while (true) {
      const next = await completeWithAbort(signal, iterator.next());
      if (next.done) return;
      yield next.value;
    }
  } finally {
    void iterator.return?.();
  }
}

function abortError(): Error {
  const error = new Error("aborted");
  error.name = "AbortError";
  return error;
}
