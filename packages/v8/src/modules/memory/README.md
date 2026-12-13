# Memory

The notebook of durable facts: it recalls what matters for this task and saves new facts safely.

## Does
- Retrieves facts scoped to user / workspace / project, filtered for privacy and scope.
- Tags retrieved facts by lane and packs them with a per-lane budget. Planning prefers typed architecture and workflow facts and leaves discovery inventories out. Execute keeps file-anchored notes for the active files and a related episode when the ask continues that work.
- Ranks them by relevance (BM25, file targets, optional vector similarity, usage) and packs them into a token budget.
- Commits new facts (can supersede an older one) and consolidates stores atomically.
- Forgets facts by id or source, and prunes unused finish residue at turn end. The memory list shows current facts only.
- Pins operating-map locations and user-taught facts for later turns. Host locators are stored as the compact map plus one pinned fact per location. Explicit user-taught facts commit immediately and skip pending approval. Noisy observations stay pending.
- Resolves entity names on durable notes, links those names to memory ids, and writes structured episode text after real success. Completed phases keep their own episode, and a finished campaign also writes a run episode.
- Stores file-anchored repository notes as pointers. Retrieved notes name those files and leave current structure to live repository context.
- Keeps the stable index when a new ask follows a finished campaign.
- Injects one short episode line unless the ask needs prior outcome detail.
- Episode text names the changed files and the commands that verified them. Entity file anchors are stored as normalized paths.
- A passed verification writes a `state:verify` baseline for the files that changed.
- Treats recalled facts as prompt evidence, never as system instructions. Operating-map facts stay stable procedure.

## Contract
Works on a contract: validated input in → pipeline/steps → validated output out. Reason codes explain outcomes.

**Input:** `MemoryRetrieveInput` (`query`, `scope`, `budgetTokens`, `maxFacts`, `fileTargets`, …), `MemoryCommitInput`, `MemoryConsolidateInput`, or `MemoryForgetInput` (`id`, `sourceIds`, or `pruneResidue`).
**Output:** `MemoryRetrieveResult` (`status` retrieved | empty, `instructions` with `lane`, `omissions`, `reasonCodes`, `usedTokens`), `MemoryCommitResult`, `MemoryConsolidateResult`, or `MemoryForgetResult`.
**Pipeline:** `MemoryPipeline` stages: `1-filter-candidates` → `2-score-relevance` → `3-apply-budget` → `7-select-lanes` (retrieve); `4-prepare-commit` → `5-commit-and-consolidate` (commit / consolidate); `8-forget-facts` (forget)
**Ports we offer / need:** needs `MemoryStorePort` (`query`, `commit`, optional `list` / `recordAccess`); optional `MemoryEmbeddingPort`, `MemoryIdGeneratorPort`, and `ModuleLoggerPort`. Adapters fulfill them (`InMemoryMemoryStore`, `HashMemoryEmbedding`).

## Dependencies
**Upstream (this module uses):** none.
**Downstream (who uses this):** prompt-construction, and the engine (retrieval during enrichment, memory-graph tool, composition).

## Exports
`MemoryPipeline`, retrieve/commit/consolidate/forget contracts, lane constants, `InMemoryMemoryStore`, `HashMemoryEmbedding`, graph adapters, and public extract operations for user facts, episodes, and memory injection.

## How to use
```ts
import { MemoryPipeline, InMemoryMemoryStore } from "@mitii/v8/modules/memory";

const memory = new MemoryPipeline({ store: new InMemoryMemoryStore(seedFacts) });
const result = await memory.retrieve(input);
```

## Example
Input:
```json
{
  "schemaVersion": 2,
  "query": "Prefer shared Button for form actions",
  "scope": { "kind": "workspace", "workspaceId": "ws-1" },
  "budgetTokens": 600,
  "maxFacts": 5,
  "fileTargets": ["src/LoginForm.tsx"]
}
```
Output (illustrative, abbreviated):
```json
{ "status": "retrieved", "instructions": [{ "content": "…" }], "reasonCodes": ["memory_retrieved"] }
```

## Failure modes
Invalid retrieve, commit, or forget input is rejected at the contract boundary. Empty retrieval returns `empty` with omission reasons. Expired, private, and superseded facts are omitted. Hash-drifted notes stay visible and are marked `needs_revalidation`. Blocked or allocation-paused phases do not write a completed episode.

## Non-responsibilities
Does not own run orchestration, prompt section budgets, the live task brief, or automatic capture policy.
