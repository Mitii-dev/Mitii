# Tool recovery

Host-facing tool-call summaries, rejected-tool / rejected-mutation recovery
nudges, and recovery of tool calls leaked as markup in assistant text.

## Owns
- `summarizeToolCall`
- Rejected mutation / tool recovery messages + targeted-discovery gating
- `recoverLeakedToolCallsFromMarkup`
- Repeated-failure guards (`RepeatedToolFailures`), called by the turn loop for
  every settled call:
  - after `PATCH_REJECTIONS_BEFORE_REREAD` (2) rejected edits on one file, the
    tool result's note tells the model to re-read the file and resend one full hunk;
  - a command (`argv` + `stdin`) that fails again with the same exit code and
    output, with no edit or other command in between, gets the note "identical
    to call #N; change approach"; the next identical call is refused before it
    runs with `tool_repeat_identical_failure`. A passing or timed-out run,
    changed output, a successful edit, or a different command resets it, so
    polling and retries after a change pass through. There is no global retry cap.

## Does not own
- Tool execution / grant enforcement
- Soft tool-loop guard (loop-rails)
- Leak *detection* for incomplete turns (→ `helpers/loop-turn`)
