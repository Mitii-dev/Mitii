# Plan discovery (runtime)

Bounded readonly discovery before PlanningPipeline (S3A-DISCOVER).

## Owns
- Whether/how to run a discovery pass (`shouldRunDiscoveryPass`, `runDiscoveryPass`)
- Agent-like multi-turn research (`runDiscoveryModelLoop`) under the discovery budget (Plan mode = 2× Agent)
- Dig-until-floor policy (`DiscoveryDigPolicy`) — keep researching until evidence floor OR hard stop
- Root recon when focus paths are empty (`DiscoveryRootPeeks` — list + capped high-value reads)
- Quality floor + sufficiency (`EnforceDiscoveryQualityFloor`, `PlanDiscoveryQuality`)
- Discovery strategy contract (`applyPlanModeDiscoveryContract`)
- Scope-phase bounds / clarify draft / next-phase answer formatting
- Planning follow-up detection + path utils
- Planning query / path hints / preferred seed paths (`PlanningQuery`, `PlanningPathHints`)
- Discovery seed-path hygiene (`DiscoverySeedPaths`)
- Readonly discovery grant surface

## Dig completion (no infinite loop)

Plan live research (`preferLiveResearch`) sets `keepDiggingUntilFloor`:

Each dig turn runs a short LLM progress assessor (`progressPct` 0–100, `readyToDraft`, `gaps`). Progress is streamed as a reasoning preview. After a hard cap, one final assess call records remaining gaps.

| Stop when | Meaning |
|---|---|
| LLM ready | `readyToDraft` + progress ≥ ready bar + dig-loop floor (`countDigLoopReads`) → draft |
| Stagnation | Idle with no new dig-loop evidence after `maxIdleTurns + idleNeedReadsDeferral` |
| Soft numeric floor | Fallback only when the assessor is unavailable |
| Safety ceiling | `resolveKeepDiggingSafetyLimits` — runaway guard only, not “draft because N turns elapsed” |

**Plan keepDigging:** soft `DiscoveryPassBudget` turn counts are guidance. Dig continues until ready (or stagnation). Soft turn expiry must not force a hollow draft.

**Provenance:** focus/root peeks (`discovery_focus_peek` / `discovery_root_peek`) are warm-start only. Dig floors and idle use dig-loop reads (`discovery_tool_read`) exclusively — peeks cannot clear the bar. While dig-loop coverage is thin or the assessor is incomplete, list/tree-only turns emit `discovery_dig_idle_need_reads` and nudge `read_file`.

## Does not own
- Discovery budgets (→ `modules/window-budget`)
- Shaped profile registry (→ `runtime/helpers/shaped-discovery`)
- Plan strategy / clarify draft content builders (→ `modules/planning`)
- Scope-fork suspend (→ `runtime/helpers/gates`)

## Engine
`engine/v8-engine/modules/plan-discovery/*` is thin re-exports of this folder +
window-budget.
