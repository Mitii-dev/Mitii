# Plan discovery (runtime)

Bounded readonly discovery before PlanningPipeline (S3A-DISCOVER).

## Owns
- Whether/how to run a discovery pass (`shouldRunDiscoveryPass`, `runDiscoveryPass`). Internal planning always surveys; a missing task band is treated as medium, not small.
- Agent-like multi-turn research (`runDiscoveryModelLoop`) under the discovery budget (Plan mode = 2× Agent)
- Dig-until-floor policy (`DiscoveryDigPolicy`) — keep researching until evidence floor OR hard stop
- Root recon when focus paths are empty (`DiscoveryRootPeeks` — list + capped high-value reads). When the ask names tests, specs, or tagging, root recon globs observed `*.spec` / `*.test` files so the plan can write every member of that class.
- Quality floor + sufficiency (`EnforceDiscoveryQualityFloor`, `PlanDiscoveryQuality`). Package manifests and lockfiles normally count as padding, not productive reads; for a dependency ask the registered dependency manifests (`DependencyManifests`) are the change surface and count toward the floor.
- Discovery strategy contract (`applyPlanModeDiscoveryContract`)
- Scope-phase bounds / clarify draft / next-phase answer formatting
- Planning follow-up detection + path utils
- Planning query / path hints / preferred seed paths (`PlanningQuery`, `PlanningPathHints`)
- Discovery seed-path hygiene (`DiscoverySeedPaths`)
- Readonly discovery grant surface. Medium/large passes, plan live research, and replans after writes read `["."]`; write fences stay on mutation scopes. Small execute discovery keeps the focus grant and may also read files the ask named, including `README.md` when the ask says README.

## Dig completion (no infinite loop)

Plan live research (`preferLiveResearch`) sets `keepDiggingUntilFloor`:

Each dig turn runs a short LLM progress assessor (`progressPct` 0–100, `readyToDraft`, `gaps`). Progress is streamed as a reasoning preview. After a hard cap, one final assess call records remaining gaps. The assessor is memoized on coverage (files read + search hits): a turn that adds no new evidence reuses the last verdict (`discovery_progress_memoized`). Whole-file re-reads of a path already read by the dig loop are answered locally, and gap coverage is derived from observed paths — no repository layout is assumed.

| Stop when | Meaning |
|---|---|
| LLM ready | `readyToDraft` + progress ≥ ready bar + dig-loop floor (`countDigLoopReads`) → draft. A ready verdict with at most one gap left after the evidence filter is lifted to 75 |
| Stable verdict | `discovery_dig_verdict_stable`: 3 consecutive fresh ready verdicts with the same gaps (`advanceStableReady`) + dig-loop floor, even below the ready bar |
| Stagnation | Idle with no new dig-loop evidence after `maxIdleTurns + idleNeedReadsDeferral` |
| Soft numeric floor | Used when the assessor returns nothing usable (`scored: false` — no percent or gaps are invented) |
| Safety ceiling | `resolveKeepDiggingSafetyLimits` — runaway guard only, not “draft because N turns elapsed” |

`resolveDiscoveryStop` picks the stop code of a pass (its last dig stop or `_cap` code); the plan pipeline puts it with the model turns on `stage_completed.discoveryStop`. Live tool summaries (`summarizeDiscoveryToolArgs`) name the query, path, paths and line range, so only identical calls look repeated.

**Plan keepDigging:** soft `DiscoveryPassBudget` turn counts are guidance. Dig continues until ready (or stagnation). Soft turn expiry must not force a hollow draft.

**Provenance:** focus/root peeks (`discovery_focus_peek` / `discovery_root_peek`) are warm-start only. Dig floors and idle use dig-loop reads (`discovery_tool_read`) exclusively — peeks cannot clear the bar. While dig-loop coverage is thin or the assessor is incomplete, list/tree-only turns emit `discovery_dig_idle_need_reads` and nudge `read_file`.

## Does not own
- Discovery budgets (→ `modules/window-budget`)
- Shaped profile registry (→ `runtime/helpers/shaped-discovery`)
- Plan strategy / clarify draft content builders (→ `modules/planning`)
- Scope-fork suspend (→ `runtime/helpers/gates`)

## Owner
Plan discovery lives in this folder. Discovery budgets stay in `modules/window-budget`.
