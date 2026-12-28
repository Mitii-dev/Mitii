# Tool serialize

Serialize tool results for the model without dumping secrets; budget file bodies
and change-impact payloads on line / node limits.

## Owns
- `serializeToolResultForModel`
- Output budgeting helpers (file / change-impact / JSON string clip),
  including `budgetToolOutputForModel` used for the tool message the model sees
- `toolResultContentChars(store)`: the per-result character budget, read from
  the run's window policy (`compaction.toolResultContentChars`); falls back to
  `DEFAULT_TOOL_RESULT_CONTENT_CHARS` (8,000) when no policy is set. The turn
  loop passes it to the tool runtime (read tools window their results) and to
  the tool-message formatter, which always emits valid JSON and drops to a
  clipped `outputPreview` if the budgeted message is still over budget plus
  `TOOL_MESSAGE_ENVELOPE_CHARS`.

## Does not own
- Tool execution / grant enforcement
- Compaction ladder stubs
