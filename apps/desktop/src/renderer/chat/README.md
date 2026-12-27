# Chat

Composer, post-run review strip, chronological activity timeline, markdown, mentions, plan strips, history nav.

## Assistant turn composition

1. **ActivityTimeline** — chronological flow of thinking → tools → answer text → thinking. Live “Brainstorming” uses a soft typewriter catch-up (`thinkingTypeReveal`) with a thin caret; settled segments show “Thought for Xs” (expandable). No full-chat enter animations.
   - **Answer text lives in the tree.** Each stretch of streamed text sits after the activity row it followed, one branch per line (`narration.ts`; code fences, tables, quotes and indented lines stay whole). `ChatMessage.textAnchors` records where each stretch began; `useRunStream` updates it per delta, and submit / resume settle it when the final answer trims, extends or joins the streamed text. Text without usable anchors (older history, a rewritten answer) sits at the end of the tree, above the live row, so the live row always stays last.
   - **Applied edits show as code blocks.** Once a turn's `fileChanges` arrive, each file's git diff renders under the last successful edit row that touched it (`patchBlocks.ts` → `PatchBlock`): file header with +/− counts, highlighted added/removed lines, folded past 14 lines. History drops `patchPreview`, so reloaded chats show the edit rows without the blocks.
2. **McpAppCard** — diagram cards when present (not inlined in the timeline list).
3. **Copy** — a hover copy control under a finished answer copies the whole reply; user messages have the same control (`CopyButton`).

`FileChangesCard` is not mounted in the feed; the composer review strip owns the turn's file list.

Stream paints update immediately as events arrive; typing reveal is local presentation only. `prefers-reduced-motion` skips typing/caret motion.

If the renderer loses the NDJSON fetch mid-run (for example a Chromium network-service restart), the engine keeps the run and the chat reattaches via `/v1/attach` until the run ends or the reconnect window expires. A stream that closes without a `result` line is treated as a drop. Stop posts `/v1/cancel`.

Not an activity-bar side — layout toggles (Chat / Code) live in `shell/AppTopbar.tsx` via `shell/hooks/useShellActions.ts`. Wire contract: `shared/protocol.ts` (`mitii-desktop/v1` prompt stream).

## Command output and feed scrolling

`tool_output` run events attach terminal text (`DesktopActivityItem.output`) to
the command row with the same `callId`. `ToolOutputPane` shows it under the
command like a terminal: live while running (follows the end unless the reader
scrolls up inside it), collapsed to an "Output · N lines" toggle when done, and
open when the command failed.

The chat feed follows the latest message only while the reader is at the end
(`feedScroll.ts` / `useFeedScroll`). Scrolling up releases it so streaming
output cannot pull the view back down; reaching the end or sending a message
resumes following.

## Composer surface

- Mode / approval / DB-access / thoroughness pickers come from `@mitii/ui-react` (`ComposerControls`); `ChatComposer` passes state and callbacks, Desktop supplies no icons.
- `ComposerReviewStrip` + `WorkingTreeReviewBar` render the expandable post-run changes panel above the input. Review stays Desktop-owned (not in `@mitii/ui-react`); it reads working-tree DTOs from `shared/` and does not import `git/`.

## Containers and hooks

`ChatPanel` → `ChatFeed` + `NeedsPlanningCard` + `ApprovalCard` + `ChatComposer` (+ `SuggestMenu`). State and actions live in `hooks/` (`useRunSubmit`, `useRunResume`, `useRunStream`, `useThreadActions`, `useSuspensionActions`, `usePlanActions`, …) and are wired by `app/useAppModel.ts`.

Agent runs that route to plan show a one-line **Planning** status (`NeedsPlanningCard`, aligned with the plan strip) while the plan is drafted. A ready plan suspends for review: the plan card lists phases and steps, **Open plan** opens `.mitii/plans/*.md`, and **Build** starts execution.

## Approval card

An `apply_patch` approval renders the proposed edits as a diff per file (`patchPreview.ts` → `DiffView`, line numbers off because the hunks are synthetic); other tools show their arguments.

## Last commands footer

After a finished assistant turn, `CommandRunsFooter` shows the last three
commands the turn ran (`commandRuns.ts`, `lastCommandRuns`), oldest first, each
with its argv, outcome (`ok` / `failed`), the engine reason such as `timeout`,
and its terminal output (collapsed unless the command failed). A command is any
tool call whose `effect` is `process`; the engine sets that on `tool_started` /
`tool_completed`, so no tool names are matched in the UI. Turns that ran no
command show nothing.
