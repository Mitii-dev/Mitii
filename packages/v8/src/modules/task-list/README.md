# Task List

The live work brief the agent carries: plan step body, files, done-when, verify, and progress.

## Does
- Validates replace / patch / clear updates to the live list. Runtime-seeded and plan-backed rows ignore model replace, patch, and clear, and settle from evidence. `update_todos` is hidden from the execute tool surface.
- Creates a temporary discovery list.
- Derives plan-backed rows with the full step body, including likely-modify paths, and refills the next phase as the current phase drains. A plan-sourced desk stays refillable after phase detailing rewrites step ids. The live desk starts on the first incomplete implementation phase in plan order, includes that phase's verification, and advances only after the phase work and its checks finish. A later phase named Verify does not replace unfinished earlier work. When a plan artifact exists, answer prose does not seed the desk, and hollow plans do not become tasks.
- Seeds a short brief for small agent work from the current ask, including named paths, expected files, and done-when. The loop working set carries that brief and progress ids.
- Builds the active task brief and serializes it for prompts.
- Settles completion from typed evidence, never from prose. The write list is authoritative (from plan `write`, or `targetRefs` minus `mustRead`). Typed mutation evidence (write / delete / move) satisfies those paths — including directory moves covering files under `from`/`to`. `mustRead` is context only and never blocks settle. A file already mutated earlier in the campaign satisfies a write target this step shares. A write target that needs no edit is declared explicitly through the runtime's `record_phase_outcome` claim (`PhaseOutcomeClaim`: `complete` with `unchanged[{path, reason}]` / `blocked`); `evaluatePhaseOutcome` accepts it only when each unchanged path is a declared target that was inspected this phase, and returns stable `PHASE_OUTCOME_REASON_CODES` otherwise. A phase with no declared write targets (an operation that acts through a program rather than a file edit) settles on a passing command the runtime recorded as able to change the workspace (`outcome_accepted_command_evidence`); observation-only or failing runs do not count, and `unchanged` claims are ignored because there is nothing to declare. A recorded command run carries `commandLine` as executed and, for an interpreter wrapper such as `bash -c "…"`, `programLine` as the program it ran; a `verify` declaration or `verifiedBy` claim matches either spelling. Verification rows are judged by one run: for a row with a declared `verify` command, the latest recorded run that satisfies it (`latestDeclaredRun` over `commandLineSatisfies`, including a leading `Check: ` on already-derived desks), the same run finish scores. Runs of other commands, even one the claim's `verifiedBy` names, are extra evidence and never settle a declared row. Only a row with no declared command settles on the latest run equivalent to `verifiedBy` (`commandLinesEquivalent`). Matching reads each side as written and with shell quoting removed (`shellWords`), so a declared `node -e "<script>"` matches the same script recorded as `argv.join(" ")`, while a different script or an extra word inside the quotes does not. `verifiedBy` shares the 1,000-character cap of `verify`. The matched run must also meet the declared expected result (`expectedExit` defaults to 0; optional `expectOutput` must appear in the recorded output excerpt). A listing such as `npm run` matches only that exact listing, not a later `npm run <script>`. Finish and auto-settle use that same command excerpt. A compact first-line preview is not the verify body. A non-zero exit settles only when that expected result was declared.
- Enforces limits (default 8 items, cap 12; at most one active; empty replace rejected). A row keeps up to `DEFAULT_MAX_TASK_WRITE_PATHS` write targets, which equals planning's `PLAN_STEP_PATH_LIMITS.write` so a split plan step reaches the desk whole; `mustRead`, `affected`, and `likelyModify` keep `DEFAULT_MAX_TASK_PATHS` (8).
- Row paths drop in-file locators (`README.md#Run`, `src/a.ts:12`) before matching, so a target saved with a section or line still settles when the file changes.
- A blocked row may carry `blockedBy: "environment"` (`TASK_BLOCKED_BY`): this machine refused its check, so retrying cannot change the outcome. `isEnvironmentLimitedRow` identifies such rows. `environmentBlockScope({taskList, refusedTaskId, command, sameRuntime?})` returns the pending Verify rows in the refused row's phase that need the same check: the same command (`commandLineSatisfies` either way), the same program or script (`commandProgramKey`: `npm run test:profile -- smoke` → `npm run test:profile`, `npx wdio run x` → `npx wdio`), or a caller-supplied runtime match.
- Title clipping keeps a split-step `(part k/n)` marker whole and only keeps a word as a path token when it carries a letter-led extension or a separator next to a letter.

## Contract
Works on a contract: validated input in → pipeline/steps → validated output out. Reason codes explain outcomes.

**Input:** `TaskListApplyInput` (source + operation), or a `PlanArtifact` (optionally with the current `TaskList`).
**Output:** `TaskListApplyResult` (status, resulting list, reason codes such as `task_list_replaced`), plus `TaskBrief` for the active row.
**Pipeline:** `TaskListPipeline` stages: `1-apply-update` | `2-create-discovery` | `3-derive-from-plan` | `4-refill-from-plan` | `7-build-task-brief` | `8-seed-agent-brief`
**Ports we offer / need:** none of its own; optional `ModuleLoggerPort`. No adapters are required.

## Dependencies
**Upstream (this module uses):** planning (`PlanArtifact` type, `PLAN_STEP_PATH_LIMITS`), repository-state (`normalizeRepoPathText`).
**Downstream (who uses this):** the runtime campaign, prompt packing, and host phase progress.

## Exports
`TaskListPipeline`, apply contracts, `TaskBrief`, `buildTaskBrief`, `seedAgentBrief`, `bindTaskEvidence`, brief serialization helpers, and the environment block helpers (`TASK_BLOCKED_BY`, `isEnvironmentLimitedRow`, `environmentBlockScope`, `commandProgramKey`).

`seedAgentTasks` records paths named in an ad-hoc ask as `affected` scope only (scoped package names like `@scope/pkg` are not paths). It never declares required `write`/`mustRead` targets: wording cannot prove an ask needs writes, so the row settles from recorded mutation evidence (`task_evidence_edits`) or the phase outcome.

## How to use
```ts
import { TaskListPipeline, buildTaskBrief } from "@mitii/v8/modules/task-list";

const pipeline = new TaskListPipeline();
const applied = pipeline.apply(input);
const derived = pipeline.deriveFromPlan(plan);
const brief = buildTaskBrief(derived.taskList);
```

## Example
Input:
```json
{
  "schemaVersion": 1,
  "source": "agent",
  "operation": {
    "type": "replace",
    "items": [
      { "id": "inspect-login", "title": "Inspect src/LoginForm.tsx", "status": "active" },
      { "id": "add-loading", "title": "Add pending button state", "status": "pending" }
    ]
  }
}
```
Output (illustrative, abbreviated):
```json
{ "status": "applied", "reasonCodes": ["task_list_replaced"] }
```

## Campaign attachment
`deriveFromPlan` / refill scope to the **active plan phase** (heavy unit). Overflow refill advances to the next phase when the current window is exhausted. Discovery and open-questions skeletons never own Continue.

Host progress uses `activePhaseId`, `completedPhaseIds`, and phase status from evidence. `update_todos` is not the progress owner. The live brief stays on Continue turns and on execute follow-ups that continue the open work. New asks, steers, and unrelated follow-ups drop leftover campaign focus. Leftover rows do not ask Continue.

## Failure modes
Hollow plans do not derive live rows. Path mismatch leaves the active row open. Blocked rows stay incomplete, except environment-limited rows, which runtime treats as terminal.

## Non-responsibilities
Does not plan, run tools, verify work, or persist host UI state.
