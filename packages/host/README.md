# `@mitii/host`

Shared **host kit** for Mitii apps (CLI, VS Code, Desktop, ACP).

Durable filesystem adapters, workspace indexing, shared start-input assembly,
and host UX helpers that must not live in `@mitii/v8` or `@mitii/sdk`.

```text
apps/cli | apps/vscode | apps/desktop | apps/acp
        |
        v
  @mitii/host     <- this package
        |
        +--> @mitii/search-kit   (web retrieval helpers)
        |
        v
  @mitii/sdk
        |
        v
  @mitii/v8
```

Forbidden: `host -> apps`, `sdk -> host`, `v8 -> host`, `search-kit -> host|sdk|v8`.

## Install

```bash
npm install @mitii/host
```

Requires **Node.js 20+**. Depends on `@mitii/sdk`, `@mitii/v8`, `@mitii/search-kit`, and `zod`. Optional: `@lancedb/lancedb` for the vector store, `onnxruntime-node` / `onnxruntime-web` for bundled MiniLM embeddings, `es-git` (libgit2) for fast GitPort status, `tree-sitter` native grammars for faster parse, `@vscode/ripgrep` for bundled `rg`, `@ast-grep/cli` for bundled `ast-grep`/`sg`, `@scip-code/scip` + `@bufbuild/protobuf` to decode `.mitii/scip/index.scip`. Background SCIP generation uses local/`PATH` `scip-typescript` when available (else existing `.mitii/scip/` artifacts). License: **AGPL-3.0-or-later**.

### Speed / accuracy tool unlocks

| Capability | Preferred binary | Fallback |
|---|---|---|
| `search_files` | `@vscode/ripgrep` (`rgPath`) | PATH `rg`, then filesystem walk |
| `structural_search` | `@ast-grep/cli` native `ast-grep` | PATH `ast-grep` / `sg` |
| SCIP → `symbol_refs` | `.mitii/scip/index.jsonl` or decoded `index.scip` | generate via `scip-typescript` into `.mitii/scip/`, then `@scip-code/scip` decode. Inferred `tsconfig.json` is removed after generation so indexing does not mutate the project tree. |

Place prebuilt SCIP at `.mitii/scip/index.jsonl` or `.mitii/scip/index.scip` (also accepts workspace-root `index.scip`). Enrichment is scheduled after lexical index and never blocks publish.

Published on `v*` release tags. For local development, consume via the workspace (`pnpm --filter @mitii/host`).

## Intent

V8 is host-neutral. Apps still need:

1. **SQLite** (Electron-native in VS Code, `better-sqlite3` in CLI)
2. **On-disk workspace state** under `.mitii/` (indexes, checkpoints, memory, skills)
3. **Wiring** of V8 pipelines that touch the filesystem / optional vendors (LanceDB, Brave)
4. **Shared config UX** (provider presets, LlmPort factory, connection probe)

`@mitii/host` centralizes those so CLI and VS Code stay thin and do not drift.

Apps still own environment-specific pieces: secrets, settings UI, MCP, IDE diagnostics, git adapters, and (in VS Code) Memento-backed memory if preferred over the file store. When no TypeScript language service is available, `createHostLanguageServices` still wires `createNodeJsDiagnosticsPort` so CLI `read_diagnostics` can surface Node module-load errors for `.js` / `.mjs` / `.cjs`.

Every diagnostics port `createHostLanguageServices` returns (and the VS Code Problems-panel port) is wrapped by `withJavaScriptBindingDiagnostics`. Language services and editors report nothing for untyped JavaScript unless the project enables `checkJs`, so it adds the binding errors that fail at runtime regardless of types, for `.js` / `.jsx` / `.mjs` / `.cjs`:
- a name that is never declared or imported, and is not a browser, Node, CommonJS-wrapper, or installed type-package global;
- a relative import of a file that does not exist (asset imports that exist are fine);
- a named or default import that a workspace ES module does not export (CommonJS exports are never judged);
- JSX syntax errors, which Node cannot parse.

It uses Mitii's bundled TypeScript in memory, never executes workspace code, drops type opinions, and does not repeat findings the inner port already reports. Ports also report `coversFile`, so `read_diagnostics` can name files nobody analyzed. Failure mode: a global injected only by bundler config (for example a `define` constant) is reported as undeclared; findings that already existed before an edit are filtered by the baseline comparison.

## Source layout

```text
src/
  index.ts                 # public entry - import from `@mitii/host`; re-exports public/*, client, start
  public/                  # re-export-only domain facades: sqlite, indexing, repository, ports,
                           #   corpus, recipes, prompt-preview, config, automation, product, session-log
  sqlite/                  # injection contract for openDatabase
  indexing/                # embeddings, full index, fingerprint snapshot, pipeline health
    bundled-embedding/     # on-device MiniLM source (native ONNX + WASM)
    treeSitter/            # native + web-tree-sitter; V8 injects query text
    scip/                  # background SCIP → symbol_refs enrichment
  repository-context/      # createHostRepositoryContext
  corpus/                  # optional `.mitii/corpus/` index + retrieval source
  runtime/                 # child-run narrowing helpers
  client/                  # createHostClient: shared createMitiiClient composition
  start/                   # prepareStartInput: shared MitiiStartInput assembly
  ports/                   # search, ripgrep/FTS, ast-grep, git (libgit2), network, memory, skills, checkpoints
  prompt/                  # project rules loader -> start({ projectRules })
  config/                  # provider presets (not a V8 port)
  session-log/             # live .mitii/logs JSONL (Desktop/VS Code/CLI parity)
  sandbox/                 # OS process sandbox (seatbelt / bubblewrap / docker|podman)
  internal/                # private helpers (not public)
```

Prefer importing from `@mitii/host`. Do not import `internal/`.

## Contract

| Host API | Satisfies | Notes |
|---|---|---|
| `OpenHostSqliteDatabase` | Host injection | Required by indexing + repository context |
| `OpenAiCompatibleEmbeddingProvider` | V8 `EmbeddingProvider` | HTTP Ollama / OpenAI-compatible embeddings |
| `createBundledMiniLmEmbeddingProvider` | V8 `EmbeddingProvider` | On-device MiniLM (native ONNX, WASM fallback) |
| `createLanceDbConnection` | V8 `LanceDbConnectionPort` | Optional `@lancedb/lancedb` vector store |
| `runFullWorkspaceIndex` | Orchestrates V8 index runtime | Writes `.mitii/repository-index.sqlite`, LanceDB, graph/map |
| `readIndexPipelineHealth` / `formatIndexPipelineHealthLines` | Index observability | Code / FTS5 / Embeddings / Graph / native status from `.mitii/` |
| `runCorpusIndex` / `CorpusRetrievalSource` | Optional corpus RAG | Indexes `.mitii/corpus/` markdown/text → `index.json`; hybrid `additionalSources` when `corpusEnabled` |
| `buildWorkspaceSnapshot` | Builds `PublishRepositoryStateInput` | Fingerprint-only; indexes marked unavailable. `roots[0].rootId` is the workspace directory basename. |
| `createHostRepositoryContext` | V8 `RepositoryContextPipeline` | Hybrid retrieve + file-map fallback. File-map fallback honors `folderPrefix`. Optional `corpusEnabled` (default false). |
| `createWorkspaceCheckpointStore` | SDK checkpoint store | `.mitii/checkpoints/` |
| `createWorkspaceVerificationStore` | Verification record store | `.mitii/verification/` |
| `createWorkspaceReviewStore` | Review record store | `.mitii/review/` |
| `createWorkspaceMemoryStore` | V8 `MemoryStorePort` | `.mitii/memory/facts.json` plus `operating-map.json` (queue, file locks, `transact`, recovery guards, honest deletes) |
| `listPendingMemories` / `approvePendingMemory` | Memory approve queue | `.mitii/memory/pending.json` — `autoPromote` default false |
| `narrowChildStartInput` | Child-run helper | Mode ≤ parent; deny-only `userSafetyRules`; `enabled` default off |
| `createWorkspaceKnowledgeGraph` | V8 `KnowledgeGraphPort` | `.mitii/memory/graph.jsonl` (entities/relations beside facts) |
| `createOptionalSearchPort` | V8 `SearchPort` | Multi-provider via `@mitii/search-kit` (SearXNG / Brave / Tavily). SecretStorage `mitii.search.apiKey` or env keys. |
| `createHostNetworkPort` | V8 `NetworkPort` | Content-aware wrapper: SO / GitHub issues / Wiki / arXiv / HTML readability before raw HTTP. |
| `openSessionLog` / `createMitiiThreadSessionId` | Host session JSONL | Live `.mitii/logs/MM-DD-YYYY-HH-MM-thread_….jsonl` (CLI / Desktop / VS Code parity) |
| `createFileSystemSkillsCatalog` | V8 `SkillsCatalogPort` | SDK bundled `skills/` + `.mitii/skills` |
| `buildWritingRecipeAsk` | Host recipes | Force-attach commit / PR / changelog skills + git context |
| `buildFixReviewFindingsAsk` | Host recipes | Compile review findings → Agent prompt + `fix-review-findings` skill (no ToolGrant) |
| `compileRecipeToStartInput` / `RecipeSpec` | Parameterized recipes | Prompt/mode/skills/autonomy only — never widens ToolGrant |
| `loadRecipeSpec` | Parameterized recipes | Load `.mitii/recipes/<id>.json` (schemaVersion: 1) |
| `loadProjectRules` | SDK `projectRules` | `AGENTS.md`, `.mitii/rules`, `MITTII.local.md` |
| `PROVIDER_PRESETS` / `getProviderPreset` | Host config only | Prefills base URL / model / adapter |
| `createHostLlmPorts` | Host composition | Echo, OpenAI-compatible, Anthropic, Gemini. Provider and model-family traits come from `config/model-traits` (e.g. the documented reasoning-off body, or disabling forced tool choice for thinking endpoints) and merge under user capabilities. |
| `testProviderConnection` | Host UX | Probe without starting a run |

## `createHostClient`

Every host (CLI, VS Code, Desktop, ACP) composes the same stack around `createMitiiClient`. `createHostClient(options)` owns that composition so hosts only pass what differs.

| | |
|---|---|
| **Input** | `workspaceRoot` (or `undefined` for chat-only), `workspaceId`, `llm: { understandingLlm, runLlm }`, optional `env`, `defaultMode`, `defaultSessionId`, `sandbox`, `mcp`, `search`, `skills`, `memory`, `repositoryContext`, and host port overrides (`processPort`, `network`, `diagnostics`, `codeNavigation`) |
| **Output** | `{ client, repositoryState, tools?, verification?, git?, mcpToolDefinitions, memoryStore?, memoryEmbedding? }` |
| **Owns** | tool runtime, verification, `InMemoryRepositoryStateStore` + pipeline, disk skills, workspace memory, sandboxed process port, MCP registry + tool definitions, workspace checkpoints, repository graphs |
| **Hosts own** | LLM port resolution and secrets, settings, IDE diagnostics / code navigation, SQLite opener, the repository-context wrapper (passed as a callback receiving `{ repositoryState, workspaceRoot, git }`) |
| **Failure** | `HostClientOptionsError` with `code` in `invalid_workspace_id`, `invalid_default_mode`, `invalid_sandbox` (scalar options are Zod-validated) |

Helpers: `readSandboxOptionsFromEnv(env)` parses the shared `MITII_SANDBOX*` contract (including `MITII_SANDBOX_LIFECYCLE`); `createHostClient` returns `sandbox.dispose()` / `sandbox.readiness` for session teardown and UI probes; OS isolation is `@mitii/sandbox` (re-exported); `buildHostSandboxPolicy` adds `.mitii/safety.json` glue (see `src/sandbox/README.md`); `bindHostMcp(manager, settings, root)` adapts any MCP manager (`@mitii/mcp` or a host-owned one) to the `HostMcpPort`.

```ts
const { client } = await createHostClient({
  workspaceRoot: cwd,
  workspaceId,
  llm: { understandingLlm, runLlm },
  sandbox: readSandboxOptionsFromEnv(process.env),
  mcp: bindHostMcp(getSharedMcpManager({ clientInfoName: 'my-host' }), mcpSettings, cwd),
  memory: { semanticIndex },
  repositoryContext: ({ repositoryState, workspaceRoot, git }) =>
    createHostRepositoryContext({ repositoryState, workspaceRoot, semanticIndex, git }),
});
```

Non-responsibilities: provider/secret resolution, UI, and SDK/V8 behavior. `clientOptions` are spread last for per-host `createMitiiClient` overrides (adversary, engine implementation).

## `prepareStartInput`

Every host (Desktop, VS Code, CLI ask, CLI connectors) should assemble
`MitiiStartInput` through `prepareStartInput` so project rules, mode profiles,
disk safety, approval presets, and database-mode overlays stay consistent.
Hosts only map settings → scalars and attach IDE/environment blocks.

| | |
|---|---|
| **Input** | `prompt`, optional `workspaceRoot` / `uiMode` / `approvalPreset` / `thoroughness` / budgets / pins / conversation / environment |
| **Output** | `{ start, effectiveMode, meta }` — `start` is Zod-validated |
| **Owns** | Approval preset mapping (`getApprovalPresetCopy`), thoroughness → depth/effort, disk rules, modes, safety merge, database overlay, skill/MCP pin merge |
| **Hosts own** | Secrets, settings UI, trust, IDE context blocks, streaming UI |
| **Failure** | `HostStartOptionsError` (`invalid_prepare_start_input`, `unknown_mode_profile`) |

```ts
const { client } = await createHostClient({ /* host ports */ });
const { start } = await prepareStartInput({
  prompt,
  workspaceRoot,
  uiMode: 'ask',
  approvalPreset: 'guided',
  thoroughness: 'medium',
  environment: hostCollectedBlocks,
});
client.start(start);
```

Helpers: `resolveApprovalPreset`, `THOROUGHNESS_MAP`. See `src/start/README.md`.

## How hosts wire it

```ts
import {
  createHostClient,
  createHostRepositoryContext,
  prepareStartInput,
  runFullWorkspaceIndex,
} from '@mitii/host';

const { client } = await createHostClient({
  workspaceRoot,
  workspaceId,
  llm: { understandingLlm, runLlm },
  repositoryContext: ({ repositoryState, workspaceRoot, git }) =>
    createHostRepositoryContext({ repositoryState, workspaceRoot, git }),
});

const { start } = await prepareStartInput({
  prompt,
  workspaceRoot,
  uiMode: 'ask',
  approvalPreset: 'guided',
});
client.start(start);
```

**Indexing:** prefer `runFullWorkspaceIndex` -> publish repository state. If that has not run, fall back to `buildWorkspaceSnapshot` (honest fingerprint: indexes unavailable).

**Incremental indexing:** feed changed paths through `createIndexPathFilter(workspaceRoot)` (scanner ignore policy, `.gitignore`, security filter, absolute → relative) into `createDebouncedIncrementalIndexTrigger`. The trigger never drops a path: flushes cap at `INCREMENTAL_INDEX_MAX_PATHS_PER_FLUSH` and drain the rest next; an `onFlush` outcome in `INCREMENTAL_INDEX_RETRY_STATUSES` (`skipped`, `deferred`, `locked`, `cancelled`) or a throw re-queues with backoff up to `INCREMENTAL_INDEX_MAX_RETRY_MS`; `getDirtyPaths()` lists changed-but-not-yet-indexed paths. `runFullWorkspaceIndex({ filePaths })` with a previous full index is a scoped run: it scans only those paths (`includePaths`), skips unchanged hashes, removes index rows for paths now missing or ignored, and keeps `fileCount`, `snapshotFingerprint`, and graph/map artifacts from the last full index (the next full run sees a new fingerprint and rebuilds them). Without a previous index it falls back to a full scan. `search_files` FTS hits are served only while every hit file is unchanged since `indexed_at`; otherwise the query runs on live ripgrep.

**Index pipeline health:** call `readIndexPipelineHealth({ workspaceRoot })` (or CLI `mitii index --status`) to see which pipeline is ready vs failed: Code Index, Text FTS5, Embeddings, Graph/Map, Tree-sitter, and native sqlite / LanceDB / ONNX. Overall is `ready`, `lexical_only`, `running`, `failed`, or `missing`.

**Semantic retrieval** is off unless the host passes `semanticIndex.enabled` (and a ready embedding profile). When disabled, repository context logs `semantic_index_disabled` and falls back to path-based discovery.

**Memory** persists under `.mitii/memory/facts.json` when `createWorkspaceMemoryStore` is injected. Host memory adapters live under `ports/memory/`. Latest `loc:` claims are also written to `operating-map.json` beside the facts. The adapter accepts validated facts and returns validated facts through `query`/`list`; `list` shows current facts only. `delete` returns `{ id, deleted, message }`. Mutations read and validate the stored envelope and every row before replacing the file using a same-directory temporary file and rename. A per-instance mutation queue serializes calls through one adapter object; exclusive directory locks coordinate separate instances and processes on the same facts file. `transact` applies a scoped decision and writes its full change set under that same lock.

A missing file is a cold start. A corrupt or unsupported envelope is an error, never an empty writable store. Supported storage versions are 1 and 2; absent legacy scope/privacy fields retain their existing defaults, and valid date offsets normalize to UTC. Invalid metadata is no longer silently replaced with defaults. Valid rows in a partially damaged envelope remain readable, but commits, deletes, and access updates reject until recovery, including when duplicate IDs or unknown fact fields would otherwise be discarded. Failed write validation never filters a fact out of the replacement envelope.

`MemoryStorageError`, `memoryStorageErrorCodeSchema`, and the inferred `MemoryStorageErrorCode` are public exports. Error messages contain no stored payloads:

| Code | Meaning |
|---|---|
| `memory_storage_corrupt` | Invalid JSON or envelope shape; reads and mutations reject |
| `memory_storage_version_unsupported` | Unsupported storage version; reads and mutations reject |
| `memory_storage_recovery_required` | Invalid rows or duplicate IDs; valid rows remain readable but mutations reject |
| `memory_storage_invalid_fact` | An incoming or updated fact fails validation; mutation rejects |

Filesystem errors other than a missing file propagate unchanged. The memory pipeline can still return recoverable facts when access updates fail, with an access-touch warning. These guards apply to the file fact adapter; pending drafts and observations share atomic write + lock helpers and content sanitization, while graph persistence and VS Code Memento have separate owners with matching content-policy expectations.

For recovery, stop writers, preserve a copy of the original file, and restore a verified supported envelope from a backup or explicitly repair its invalid rows. Do not substitute an empty file. Unsupported versions need a compatible Mitii version or an explicit migration. The next operation rechecks disk, so a repaired file can be used without recreating the adapter. Automatic repair, backups, and schema migration are not performed by this adapter. A crashed writer's lock directory is retained until recovered; other writers fail after a short wait rather than taking over a stale lock.

## Naming note: `WorkspaceSnapshot`

`buildWorkspaceSnapshot` returns a **host fingerprint result**. That is **not** the V8 `WorkspaceSnapshot` type used inside indexing/retrieval.

## What stays outside this package

| Concern | Owner |
|---|---|
| Provider secrets / API keys | App |
| Semantic index settings resolution | App |
| VS Code Memento memory | `apps/vscode` |
| MCP, diagnostics, git | App |
| Agent algorithms, prompts, tool policy | `@mitii/v8` via `@mitii/sdk` |

## On-disk layout (workspace)

```text
<workspace>/.mitii/
  repository-index.sqlite
  lancedb/                 # optional vector store
  index-runtime.json
  checkpoints/             # suspended AgentRunCheckpoint JSON + restore/
    restore/<runId>/       # RestorePoint schemaVersion 1 (undo after mutations)
  memory/facts.json
  memory/operating-map.json
  skills/<id>/SKILL.md     # workspace overrides (same name wins)
  rules/**/*.md
```

Unknown RestorePoint schema versions are ignored. Clear with
`rm -rf .mitii/checkpoints` (no dual deserializer).

## Skills and writing recipes

- **Catalog:** `createFileSystemSkillsCatalog({ workspaceRoot, contentMode: 'metadata' })` loads SDK-bundled skills then workspace `.mitii/skills/`. Adjacent bundled roots count only when they contain `SKILL.md` files, so a helper-only `engine/skills` directory cannot shadow the staged pack.
- **Format / pack notes:** [`packages/sdk/skills/README.md`](../sdk/skills/README.md).
- **Writing recipes:** `buildWritingRecipeAsk({ recipe: 'commit-message' | 'pr-summary' | 'changelog', workspaceRoot })` gathers git context and returns `requiredSkillIds` for VS Code SCM helpers and CLI.
- **Parameterized recipes:** `RecipeSpec` (`schemaVersion: 1`) under `.mitii/recipes/<id>.json`. `compileRecipeToStartInput` fills `prompt` / `mode` / `requiredSkillIds` / `autonomyPreset` only — Decision Policy still owns grants. CLI: `mitii recipe run <id> --param k=v`.

## Database mode

Read-only NL→SQL overlay for Desktop, VS Code, CLI, and ACP. See [`src/database-mode/README.md`](./src/database-mode/README.md) and [`ARCHITECTURE.md`](./src/database-mode/ARCHITECTURE.md).

```ts
import {
  isDatabaseUiMode,
  resolveDatabaseModeStart,
  mapUiModeToAgentMode,
} from '@mitii/host';

if (isDatabaseUiMode(uiMode)) {
  const overlay = resolveDatabaseModeStart({ workspaceRoot });
  client.start({
    mode: mapUiModeToAgentMode(uiMode), // 'ask'
    ...overlay.startFields,
  });
}
```

- Builtin profile slug: `database` (ask + read/mcp/command; no edit)
- Forced skill: `nl-sql-analyst`
- Pins installed DB MCP via `requiredMcpServerIds` (Ask MCP grant); plain Ask is unchanged

## Index pin and reuse

`buildWorkspaceSnapshot` / `resolveFingerprintRootId` set `roots[0].rootId` to the workspace directory basename (not a hardcoded `"workspace"`). That keeps fingerprint identity stable across republish.

VS Code `hostAsk` reuses an existing `.mitii/repository-index.sqlite` when `getLatest` is empty: it publishes that fingerprint pin and skips a full reindex. File-map fallback in `createHostRepositoryContext` filters snapshot/map paths with `folderPrefix`.

### Corpus indexing (optional)

Place markdown/text under `.mitii/corpus/`, then call `runCorpusIndex({ workspaceRoot })` to write `.mitii/corpus/index.json` (file list + chunk excerpts). Pass `corpusEnabled: true` to `createHostRepositoryContext` to register `CorpusRetrievalSource` via hybrid `additionalSources` when that index exists. Default remains off.

## Development (monorepo)

```bash
pnpm --filter @mitii/host typecheck
pnpm --filter @mitii/host test
pnpm --filter @mitii/host build
```

## Links

- Repo: [Mitii-dev/Mitii](https://github.com/Mitii-dev/Mitii)
- Runtime: [`@mitii/v8`](https://github.com/Mitii-dev/Mitii/tree/main/packages/v8)
- SDK: [`@mitii/sdk`](https://github.com/Mitii-dev/Mitii/tree/main/packages/sdk)
