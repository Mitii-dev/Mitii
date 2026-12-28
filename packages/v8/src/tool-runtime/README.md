# Tool Runtime

Tool Runtime is the enforcement and execution layer for tools. It receives model-requested tool calls from the v8 engine, validates them against the current `ToolGrant`, executes through host ports, and returns a bounded `ToolResult` with audit information.

Tool Runtime never decides that a tool should be allowed. It only enforces the grant it receives.


## Responsibilities

- Validate `ToolInvocationInput`.
- Check tool name, effect, path scope, command rules, network hosts, output limits, and mutation batch limits.
- Execute built-in or custom tools through registered definitions.
- Sanitize, redact, and truncate tool output.
- Emit structured audit data for every call.
- Support mutation rollback where the executed tool provides enough information.

## Structure

```text
tool-runtime/
  catalog/                  Zod schemas by family (≤600); defineTool
  pipeline/                 ToolRuntimePipeline + preflight stages
  contracts/
    input/                  ToolInvocationInput
    output/                 ToolResult, ToolCapability
    ports/                  Filesystem, process, network, git, diagnostics, search
    errors/                 ToolRuntimeErrors
  actions/                  Grant validation, mutation batch validation, built-ins
  providers/                 Node and in-memory host adapters
  constants.ts              ONE built-in ID list (Decision Policy re-exports)
  internal/                 Registry, shadow, normalize/, sanitization, budgets
  tests/                    Registry, grant, mutation, ID-contract, network tests
```

## Main Types

- `ToolInvocationInput`: `callId`, `toolName`, raw `arguments`, exact `grant`, `workspaceRoot`, and optional `pinnedState`.
- `ToolResult`: status, reason code, optional output, truncation/redaction flags, duration, bytes, warnings, and audit event.
- `ToolRuntimePorts`: host capabilities for filesystem, process, network, git, diagnostics, search, and repository graph access.
- `RegisteredTool`: tool definition plus execute function.
- `ToolDefinition`: model-facing name, description, input schema, effects, and output limits.
- `ToolGrant`: authority from Decision Policy that Tool Runtime enforces.

## Technical Details

- `ToolRegistry` stores built-in and custom tool definitions.
- `createBuiltinToolRegistry` wires default V8 tools.
- `defineTool` creates typed custom tool definitions.
- `StructuralShadowGrantAuthorizer` can evaluate a Cedar-shaped structural grant in parallel with normal validation.
- Mutation batches enforce `maxPatchesPerCall`, `maxUniqueFilesPerCall`, and `maxPatchPayloadCharacters`. Exceeding those caps fails preflight with `mutation_budget_exceeded` (not a generic `limit_exceeded`).
- Mutation tools (`apply_patch`, delete, move) authorize against `grant.mutationPathScopes` when present; discovery tools keep `grant.pathScopes`.
- Mutation paths are canonicalized before hard-deny and grant checks (`@` strip, slash normalize, `github/…` → `.github/…`). Vendored/VCS/build trees (`node_modules`, `.git`, `dist`, `coverage`, `.venv`, …) fail closed with `path_hard_denied` (case-insensitive segments).
- `apply_patch` defaults to exact `oldText` matching (no regex). Optional `replaceAll: true` replaces every exact occurrence in that file; empty `oldText` still means create or full-file replace and rejects `replaceAll`. Optional `fuzzyMatch=true` (or host `fuzzyMatchDefault`) enables bounded recovery when exact oldText is missing (trim / indent / ±5 line window); ambiguous fuzzy hits return `patch_fuzzy_ambiguous`. Distinct reason codes describe why a hunk failed: `old_text_not_found`, `old_text_ambiguous`, `patch_fuzzy_ambiguous`, `patch_target_missing`, `patch_hash_mismatch`, `identical_old_and_new`, `patch_syntax_invalid`. For JS/TS, `patch_syntax_invalid` only fires when the post-edit bracket score *worsens* vs the pre-edit file (after stripping comments/strings); pre-existing naive imbalance alone does not block. Retryable conflicts, including no-op `identical_old_and_new`, attach clipped `currentContent` in the tool result. Every patch failure also names the rejected patch: the message gains `[patch N of M, line L]`, a `patch_syntax_invalid` message adds the bracket change of that hunk alone ("newText, compared with its oldText, has 1 unclosed `{`"), and the output leads with `rejectedPatch` (`index`, `of`, `path`, `line`, and the first 160 characters of `oldText` / `newText`). `patch_conflict` remains as a legacy umbrella for older hosts.
- Preflight coerces common model mis-encodings for `apply_patch`: a flat `{ path, oldText, newText }` object is wrapped into `{ patches: [...] }`, and a JSON-string `patches` value is parsed into an array before schema validation. For every tool, `coerceArgumentsToSchema(value, schema, notes?)` (public) turns an array or object sent as JSON text into the declared shape, including JSON encoded twice and JSON whose quotes were escaped one level too many (`[{\"path\": …}]`), follows discriminated unions by their discriminator, and appends `TOOL_ARGS_JSON_STRING_COERCED` to `notes` when it did so. Schema validation still decides: invalid JSON, the wrong container kind, unknown keys and key-case mistakes are rejected as before. CI path rewrite `github/…` → `.github/…` applies to `apply_patch`, `delete_file`, `delete_directory`, and `move_file`.
- Preflight also normalizes common discovery/command aliases via
  `normalizeCommonToolArguments`: `search_files.pattern` → `query`,
  string `maxMatches`, `run_readonly_command`/`run_command` `command` →
  `argv`, and numeric strings for ZodNumber fields.
- Process execution always goes through `ProcessPort`.
  Soft file-edit guard: `run_readonly_command` always rejects argv that looks
  like file mutation (`rm`, `mv`, mutating `git`/`npm` subcommands, redirects).
  `run_command` applies the same heuristic when `softBlockMutatingCommands` is
  set on execute options (plan-mode defense). Not a shell interpreter.
- Mutation tools serialize concurrent calls that touch the same relative path
  (per-path queue). Distinct paths still run in parallel.
- `apply_patch` accepts optional `dryRun: true` to validate/preview without
  writing (`checkpointId: "dry_run"`); post-edit diagnostics are skipped.
- Network access always goes through `NetworkPort` and host allow-lists.
- Output is bounded by the minimum of tool, grant, and session limits.
  When the serialized result still exceeds that budget, Tool Runtime replaces
  the payload with a head/tail `_mitiiBounded` preview and optionally stores
  the full UTF-8 blob via `ToolOutputSpillPort` (`outputSpill`). Hosts inject
  `InMemoryToolOutputSpillAdapter` by default; durable disk spill is optional.
- **Host port checklist (parity):** VS Code / CLI / Desktop / ACP / automation
  all inject `createHostNetworkPort` + `NodeGitAdapter` + optional
  `createOptionalSearchPort` (omit SearchPort → Decision Policy hides
  `web_search`). `hasSearchPort()` gates honest grant expansion.- `search_files.path` may be a file or a directory. Adapters MUST stat the
  root before `readdir`; a file root returns that single file.
- `search_files` stays line-oriented and returns structured matches. Its
  contract supports `mode: "auto" | "literal" | "regex"` so hosts and models
  can search text generically without depending on a specific CLI search tool.
  Auto mode prefers literal search unless the query shows clear regex intent.
- **Path containment** resolves case-insensitive and NFC-equivalent path
  components, rejects ambiguous Unicode collisions, and compares realpath'd
  targets against the physical workspace root (macOS `/var` → `/private/var`
  alias safe). Helpers: `matchDirectoryEntry`, `expandRootAliases`.
- **`fetch_url` / `fetch_docs`** support continuation windows via
  `startIndex` / `maxLength` and return `nextStartIndex` + `totalLength` when
  more content remains.
- **`sequential_thinking`** is a first-party metacognition tool (process-local
  history keyed by workspace root): revisions, branches, coerced booleans.
- **`get_current_time` / `convert_time`** are read-only IANA timezone tools.
- **Git argv safety:** path args must not start with `-`; diffs append paths
  after `--` (`GitArgSafety`).
- **Git reads:** optional `GitPort.log` / `show` / `listBranches` power
  `read_git_log`, `read_git_show`, `read_git_branches`.
- **Knowledge graph:** optional `ToolRuntimePorts.knowledgeGraph` powers
  `memory_graph_search` / `memory_graph_open` / `memory_graph_update`
  (relational memory beside MemoryFact).
- **`fetch_url` intent:** default `autonomous` checks robots.txt; `intent=user`
  skips robots for explicit user-requested URLs (distinct User-Agents).
- **`read_file` head/tail:** first/last N lines without combining with line ranges.
- **`directory_tree`:** recursive JSON tree (skips `.git` / `node_modules` by default).
- **`describe_tool`:** progressive disclosure meta-tool. Returns the full
  model-facing JSON Schema for a tool already in the grant. Cannot unlock
  tools Decision Policy did not grant. Agent Engine attaches INDEX stubs via
  `filterToolDefinitions`; execution still uses registered Zod schemas.
  Code-intelligence, diagnostics, and change-impact families keep full schemas.
- **Post-edit diagnostics:** after `apply_patch`, `collectPostEditDiagnostics`
  settles the host `DiagnosticsPort` (optional `settleDiagnostics` or poll),
  diffs against the pre-edit baseline, and attaches `newDiagnostics` plus
  `postEditDiagnostics` (`requiresRepair` when new errors appear). Never
  fails a successful write.
- **Mutation observer:** `ToolRuntimePipeline.setMutationObserver` lets a host
  see before/after contents of files a checkpointed mutation changed, keyed by
  `callId`. Display only; dry runs are skipped and observer errors are ignored.
- **Diagnostics coverage:** `DiagnosticsPort.coversFile` (optional) says
  whether the host analyzes a file at all. `read_diagnostics` lists requested
  regular files it does not cover in `uncheckedPaths`, so an empty
  `diagnostics` list is never read as "clean" for a file nobody analyzed.
  Hosts that omit `coversFile` are treated as covering everything.
- **`ToolAdversaryPort`:** optional restrict-only fence after ValidateGrant /
  shadow and before approval. BLOCK → `tool_not_allowed`; ASK →
  `approval_required`. Fail-closed by default. Never widens grants.
  High-risk set (`ADVERSARY_HIGH_RISK_TOOL_IDS`): `run_command`, deletes,
  network fetch/search, and GitHub writes. **`apply_patch` is intentionally
  omitted** — mutation budget, path scopes, exact-patch reason codes, and
  approval already cover write risk; adversary would only add latency/noise on
  the hottest path. Hosts may still wrap `apply_patch` via approval modes.

## Command policy: wrappers and approved commands

- `run_command` / `run_readonly_command` judge the program that really runs.
  An interpreter call (`bash -c "…"`, nested up to 3 deep) is unwrapped and its
  inner command must satisfy the same prefix rules; loader environment
  assignments (`LD_*`, `DYLD_*`, `PATH`, `NODE_OPTIONS`, …) and malformed
  wrappers are rejected. `innermostCommandArgv` exposes the real program for
  evidence recording.
- `grant.approvedCommands` carries exact argv lists the user approved for one
  call; an exact match skips prefix/metacharacter checks. It is single-call
  authority set only when settling an approval, never inferred.

## Process lifetime

Command tools run under `DEFAULT_COMMAND_TIMEOUT_MS` (120 s); other tools keep
`DEFAULT_TOOL_TIMEOUT_MS` (30 s). The command limit is what the model is told
in the tool description.

`run_command` and `run_readonly_command` accept an optional `timeoutSec`; the
effective limit is `resolveCommandTimeoutMs` — the smaller of the request and
the tool limit, never below one second. It lets the model observe a program
that never exits briefly instead of waiting out the full limit.

`NodeProcessAdapter` runs each command as the leader of its own process group
(`adapters/processTree.ts`). A timeout or abort kills the whole tree, then
closes the stdio pipes after a short grace period, so a descendant that
outlives its parent (a test runner under `pnpm`, a dev server) can never hold a
tool call open past `timeoutMs`.

## Non-interactive commands

Commands run without a terminal. stdin is closed (`"ignore"`) unless the
request supplies `stdin` (`run_command` / `run_readonly_command` accept up to
`MAX_COMMAND_STDIN_CHARS`), which is written and then closed. The environment
is built by `buildNonInteractiveEnv`: `NON_INTERACTIVE_COMMAND_ENV` (`CI=1`,
`GIT_TERMINAL_PROMPT=0`, editors set to `true`, pagers to `cat`, …) under the
caller's env, with leaked `npm_config_*` keys removed.

If a program still waits for input, `detectInputPrompt` recognises the prompt
tail (`(y/n)`, `? …`, `password:` …). After `promptIdleMs`
(`DEFAULT_PROMPT_IDLE_MS`) of silence on a prompt-like tail the process tree is
killed and the result is `status: "timed_out"`, `reasonCode: "awaiting_input"`,
with `awaitingInput: true`, `promptTail`, and a warning telling the model to
retry with a non-interactive flag or `stdin`. `run_readonly_command` uses
`DEFAULT_READONLY_COMMAND_TIMEOUT_MS` (60 s); `run_command` keeps
`DEFAULT_COMMAND_TIMEOUT_MS`. Both descriptions state these rules.

## Live output

`ProcessExecRequest.onOutput` receives stdout/stderr text as it is produced
(decoded per stream, so multi-byte characters never split). It is observational:
it cannot change the result and a throwing observer is ignored. `run_command`
and `run_readonly_command` forward `ToolExecuteOptions.onOutput` to it.

## Ownership Boundaries

Owns tool registration, preflight authorization, execution through ports, output safety, mutation batch limits, rollback support, and audit records.

Does not own route selection, approval UI, prompt construction, model calls, repository indexing, or verification policy.

## Public Exports

`ToolRuntimePipeline`, `ToolRegistry`, `defineTool`, `createBuiltinToolRegistry`, `BUILTIN_TOOLS`, built-in adapters, schemas, contracts, and shadow authorization helpers are exported from `@mitii/v8`.

## Tests

```bash
pnpm exec vitest run packages/v8/src/tool-runtime
```

## Example Flow

This example uses a realistic coding-agent request and shows the kind of structure this module receives and returns. The output is representative: ids, timings, and scores are examples, but the shape matches how this module is meant to be understood.

### Real Prompt

```text
I am in a React app. In src/LoginForm.tsx, when the user clicks the "Sign in" button, show a loading label and disable the button until the login request finishes. Keep the existing validation and error handling. Add or update a focused test if there is already a LoginForm test nearby.
```

### Real Input Structure

ToolInvocationInput -> ToolResult:

```json
{
  "schemaVersion": 1,
  "callId": "call-read-login",
  "toolName": "read_file",
  "arguments": { "path": "src/LoginForm.tsx" },
  "workspaceRoot": "/repo",
  "pinnedState": { "workspaceId": "workspace-1", "stateToken": "state-abc" },
  "grant": "decision.toolGrant"
}
```

### Step-By-Step Flow

1. A user sends the real prompt shown above from an editor or chat host.
2. The host attaches workspace id `workspace-1` and the explicit target file `src/LoginForm.tsx`.
3. The module receives the real structure shown in the input block.
4. The module validates schema/version/limits before doing any work.
5. The module extracts the important target: `src/LoginForm.tsx`.
6. The module keeps the user constraint: existing validation and error handling must stay intact.
7. The module performs only its own responsibility and does not cross into neighboring modules.
8. Any budget, path, state, or provider constraint is applied before output is produced.
9. The module records warnings/reason codes instead of hiding degraded behavior.
10. The module returns the realistic output shape shown below.
11. The next pipeline stage consumes that output without reinterpreting raw user text.

### Realistic Output

Tool Runtime execution returns a result like this:

```json
{
  "schemaVersion": 1,
  "callId": "call-read-login",
  "toolName": "read_file",
  "status": "ok",
  "output": {
    "path": "src/LoginForm.tsx",
    "content": "export function LoginForm() { ... }",
    "startLine": 1,
    "endLine": 120,
    "totalLines": 120,
    "eof": true,
    "truncated": false
  },
  "truncated": false,
  "redacted": false,
  "bytesProduced": 4812,
  "warnings": [],
  "audit": {
    "callId": "call-read-login",
    "toolName": "read_file",
    "status": "ok",
    "path": "src/LoginForm.tsx",
    "inputPreview": "{\"path\":\"src/LoginForm.tsx\"}",
    "bytesProduced": 4812,
    "truncated": false,
    "redacted": false
  }
}
```
