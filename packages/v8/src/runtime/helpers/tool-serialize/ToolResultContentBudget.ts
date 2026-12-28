/**
 * How much tool output content one tool message may carry to the model.
 * The run's window policy decides (`compaction.toolResultContentChars`, scaled
 * to the window); this default applies only when no policy was derived.
 */
export const DEFAULT_TOOL_RESULT_CONTENT_CHARS = 8_000;

/** Room for the message envelope (ok, status, reason, note) beyond the content budget. */
export const TOOL_MESSAGE_ENVELOPE_CHARS = 2_000;

export function toolResultContentChars(store: {
  getSlice: <T>(key: string) => T | undefined;
}): number {
  const chars = store.getSlice<{
    compaction?: { toolResultContentChars?: unknown };
  }>("windowPolicy")?.compaction?.toolResultContentChars;
  return typeof chars === "number" && Number.isFinite(chars) && chars > 0
    ? Math.floor(chars)
    : DEFAULT_TOOL_RESULT_CONTENT_CHARS;
}
