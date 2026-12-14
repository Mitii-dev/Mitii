# Gates hub

**One place** for suspend / complete (§10). Soft rails stay in `loop-rails/`.

| Entry | Job |
|---|---|
| `evaluateGates(phase, ctx)` | First matching predicate wins |
| `applyGate(verdict, ids, deps)` | Only checkpoint + complete result |

Predicates read structured `GateContext` flags only — never benchmark wording.
Resume handlers return a `ResumePlan`; flow executes it.

**Plan exit (D1 = A):** `completePlanMode` and `requirePlanApproval` both
suspend `plan_approval_required`. Plan mode sets `nextOnApprove: host_build`
(exit kind `complete_plan_ready`); agent planGate sets `replate_execute`.
Do not emit silent `plan_ready_complete` terminals for live plan mode.

### Plan exit / hollow reason-code glossary (C3)

| Code / kind | Layer | Meaning |
|-------------|-------|---------|
| `complete_plan_ready` | Exit **policy** (`resolvePlanExit`) | Plan ready for host Build — **not** a silent COMPLETE |
| `plan_ready_complete` | Legacy `TerminalKind` | Schema/tests only; live plan mode uses suspend |
| `plan_exit_complete_plan_mode` | `resolvePlanExit` | mode/route=plan → host Build via suspend |
| `plan_exit_host_build_via_suspend` | `resolvePlanExit` | Pairs with `complete_plan_ready` |
| `plan_exit_suspend_approval` | `resolvePlanExit` | Agent visible + planGate → replate on approve |
| `plan_exit_hollow_clarify` | `resolvePlanExit` | Hollow plan → clarify (non-agent) |
| `plan_exit_hollow_agent_continue` | `resolvePlanExit` | Agent keeps researching instead of hollow CTA |
| `plan_approval_required` | Gate / suspend | Checkpoint + Build/Approve CTA |
| `plan_approval_suspended` | Engine reason | Emitted when plan-approval suspend fires |
| `plan_discovery_capped_incomplete` | Dig readiness | Dig hit hard cap before ready; plan may still draft |
| `plan_build_clear_context` | Build (D21) | Dig transcript stripped on clear-context Build |
| `gate_hollow_plan_not_ready` | After plan | Hollow plan does not offer Build |
| `gate_continue_phase_allocation` | Phase allocation | Last-resort pause after in-loop allocation refreshes are exhausted; Continue resumes that phase |
| `gate_plan_hard_drift_review` | Living revise | Hard drift returns the run to plan review |
| `continue_required` | Real wall | Continue is reserved for budget, stall, auth, user steer, or allocation pause |

**Continue reasons (§10.3):** hosts see the trimmed `CONTINUE_REASONS` set.
Legacy engine strings (`exploration_stall`, `unfulfilled_execute`, …) map via
`mapLegacyContinueReason`. Rationale / reset copy lives in
`BuildBudgetWallRationale` / `BuildBudgetWallResetMessage`.

## Evacuate status

- Hub API live (P1)
- `shouldSuspendForPlanScopeFork` owned here; engine re-exports
- Suspended runs are saved through the runtime gate helpers, which normalize hub
  kinds to store wire kinds.
- Hollow post-plan task-list suspend consults `evaluateGates("after_plan", { hollowPlan })`
  before `saveSuspendedRun` (S10-EVAC partial).
- Engine call sites consult via `ConsultRuntimeGate`: early clarify, scope fork,
  plan approval, mutation approval, grant expansion, budget/continue walls.
  Checkpoint I/O remains `saveSuspendedRun` only.
