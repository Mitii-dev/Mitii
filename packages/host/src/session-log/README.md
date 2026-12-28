# Session log

Live append-only JSONL writer for Mitii runs under `.mitii/logs/` (or `MITII_LOGS_PATH`). Also owns model I/O logging and the shareable diagnostic export so Desktop, VS Code, and the CLI share one implementation.

## Responsibility

Persist a Desktop/VS Code–parity session timeline while a run is in progress (plus `*-model-io.jsonl` with secret redaction, and a redacted one-file diagnostic markdown):

- `run_start` when the log opens, with the run identity when the host passes it (`identity`, validated by `sessionRunIdentitySchema`): `model`, `provider`, `providerHost` (the base URL's host only, never credentials or path), `engineVersion`, `engineCommit` and `engineDirty` (tracked changes in the checkout the host build runs from; packaged installs have no checkout and omit both). Invalid or unknown fields are dropped, never written.
- compacted `RunEvent` lines (skips noisy content/reasoning deltas)
- `warning` keeps `message` plus optional `code`, `stage`, and `data` for filterable diagnostics
- `plan_ready` keeps objective, stepCount, and capped `stepSummaries` (not the full plan body)
- `decision_made` keeps route, task size and its source, and the routing `direction` (intent, whether the ballot fell back to the deterministic vote, and reason codes)
- `model_turn` keeps tokens, cache hit and miss tokens, `messageCount`, compaction pressure and stages, prompt cache class, and retry count
- `verification_completed` keeps status, reason codes, `runnerStatus`, `runnerReasonCodes`, `declaredChecks` (each declared command with its expected exit and output, actual exit, outcome, and output tail), the runner's per-check `checks`, and `truncated`
- `stage_completed` keeps `discoveryStop` (why the discovery dig ended and after how many model turns) and, on stage `plan_ready`, `planRejection` (why a plan pass was refused: reason code, failing quality codes, concrete step count)
- `tool_started` / `tool_completed` keep the tool `effect` class (`read`, `mutate`, `process`, `external`)
- `run_end` when the run terminates

Filenames: `MM-DD-YYYY-HH-MM-<sessionId>.jsonl` (often `thread_…`).

Each observed model call writes one `model_snapshot` record with its assembled input and streamed output when the call ends. Long messages keep their head and tail with an `…[N chars omitted]…` marker, so test summaries at the end of tool output survive. Long conversations keep the first and last messages; each logged message carries its original `index`, and the request records `omittedMessages` and `omittedMessageRange`. See the [observability audit](observability-audit.md) for coverage gaps and the snapshot format.

## Input / output

| | |
|---|---|
| **Input** | Workspace root, prompt/mode metadata, `runId` / `sessionId`, streaming `RunEvent`s, final `AgentRunResult` |
| **Output** | Append-only JSONL path; optional one-shot `session-export-*.json` |

## Ports

None. Uses Node `fs` only. Callers supply workspace root and optional `logsDir`.

## Exports

- `openSessionLog` / `appendSessionLog` / `writeSessionExport` / `findLatestSessionLog`
- `resolveMitiiSessionLogsDir` / `resolveSessionLogTextLimits`
- `sessionRunIdentitySchema` / `providerHostFromBaseUrl` / `resolveEngineCommit` (reads `.git` without running git; the dirty check runs `git status --untracked-files=no` with a 3 s timeout and is omitted when git is unavailable)
- `formatMitiiLogStamp` / `MITII_LOG_STAMP_PREFIX` / `createMitiiThreadSessionId`
- `openModelIoLog` / `findLatestModelIoLog` / `wrapLlmPortForModelIo` / `LoggingLlmPort` / `setActiveModelIoSink` / `isModelIoLoggingEnabled`
- `writeShareableDiagnostic` / `buildShareableDiagnostic` / `findLatestSessionJsonl`

## Failure modes

- Missing workspace root → no writer (`undefined`)
- Disk errors on append are not swallowed; hosts should treat logging as best-effort at the call site if needed

## Non-responsibilities

- Deciding when model I/O logging is enabled (hosts read their own settings)
- CLI/VS Code/Desktop UI rendering of events
