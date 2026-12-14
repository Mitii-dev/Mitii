/**
 * Relays live process output into `tool_output` run events.
 *
 * Chunks are coalesced so a chatty command produces a few events per second,
 * and one call can only ever emit a bounded amount — the full result still
 * reaches the model through the normal tool result.
 */

import type { RuntimeEventSink } from "./RuntimeEventChannel";

/** Longest text carried by one `tool_output` event. */
export const TOOL_OUTPUT_EVENT_MAX_CHARS = 4_000;
/** Coalescing window between events for one call. */
export const TOOL_OUTPUT_FLUSH_MS = 120;
/** Most characters one tool call may stream to the host. */
export const TOOL_OUTPUT_CALL_MAX_CHARS = 64_000;

export interface ToolOutputRelayChunk {
  stream: "stdout" | "stderr";
  text: string;
}

export interface ToolOutputRelay {
  onOutput(chunk: ToolOutputRelayChunk): void;
  /** Emit anything buffered and stop the coalescing timer. */
  flush(): void;
}

export function createToolOutputRelay(params: {
  sink: RuntimeEventSink | undefined;
  runId: string;
  callId: string;
}): ToolOutputRelay {
  const { sink, runId, callId } = params;
  let pending: ToolOutputRelayChunk | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let emitted = 0;
  let capped = false;

  const emit = (stream: "stdout" | "stderr", text: string, truncated?: true) => {
    sink?.push({
      type: "tool_output",
      runId,
      callId,
      stream,
      text,
      ...(truncated ? { truncated } : {}),
      at: new Date().toISOString(),
    });
  };

  const flush = (): void => {
    if (timer) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (!pending) return;
    const { stream, text } = pending;
    pending = undefined;
    for (let i = 0; i < text.length; i += TOOL_OUTPUT_EVENT_MAX_CHARS) {
      emit(stream, text.slice(i, i + TOOL_OUTPUT_EVENT_MAX_CHARS));
    }
  };

  return {
    onOutput(chunk) {
      if (!sink || capped || chunk.text.length === 0) return;
      const room = TOOL_OUTPUT_CALL_MAX_CHARS - emitted;
      const text = chunk.text.slice(0, Math.max(0, room));
      emitted += text.length;
      if (pending && pending.stream !== chunk.stream) flush();
      if (text.length > 0) {
        pending = {
          stream: chunk.stream,
          text: (pending?.text ?? "") + text,
        };
      }
      if (text.length < chunk.text.length) {
        capped = true;
        flush();
        emit(chunk.stream, "… output truncated", true);
        return;
      }
      if (pending && pending.text.length >= TOOL_OUTPUT_EVENT_MAX_CHARS) {
        flush();
        return;
      }
      if (!timer) {
        timer = setTimeout(flush, TOOL_OUTPUT_FLUSH_MS);
        timer.unref?.();
      }
    },
    flush,
  };
}
