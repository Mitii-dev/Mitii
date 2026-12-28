# Mitii Runtime

Runtime is the orchestration owner for start, resume, restore, and the turn loop.
Tool execution lives in `../tool-runtime/`. Domain logic stays in `modules/*`.
Edit `runtime/` for the loop and `tool-runtime/` for tool execution.

**Laws:** `ENGINE_REWRITE_PLAN.md` §0.1 / §0.2 / §17.

## Map

```text
flow/                 numbered pump (order.ts is the spine)
helpers/adapt/        host/SDK start → RuntimeStartInput
helpers/store/        Store + StoreManager (+ packTurn / buildBriefcase)
helpers/task/         TaskList briefcase format + settle advance (S11-TASK)
helpers/gates/        all suspend / complete (evaluateGates → applyGate only)
helpers/orient/       SituationPack builders (focus≠fence, cues)
helpers/enrich/       ContextBundle + retrieval + omission budgets (S11)
helpers/verify/       VerificationRequest/Outcome + baseline + budgets/wall + repair/critique + decideVerificationGate (S12)
helpers/established-facts/ mid-run observation + compiler-queue facts (survive compaction)
helpers/run-evidence/ ledger + clamp for discovery/plan/tool/verify/stop evidence
helpers/tool-serialize/ model-facing tool result JSON + output budgets
helpers/loop-turn/      turn disposition + incomplete/unfulfilled recovery
helpers/clarification/ UI-safe clarification card payload, skill load, normalize, resume amend
helpers/tool-recovery/ summarize/rejected recovery + leaked markup → tool calls
helpers/context-focus/ understanding focus + file relevance + candidate paths
helpers/preflight/     preflight grant/input/targets + unconditional capture gate
helpers/budgets/       clamp run budget + loop input tokens + wall-time/cache/turn clamp
helpers/thresholds/    agent + loop-policy thresholds + code-intel nudges
helpers/working-set/   recoverability block + mutation budget lines + sticky chars
helpers/skills/        preferred ids + skills_ready event + enrichment select (ports)
helpers/evidence-rail/ bind/recovery exhaustion terminals + sticky strip
helpers/mutation-cache/ post-mutation content/ledger/fact invalidation (ports)
helpers/handoff/      TaskHandoffNote + advance/skip/steer + Briefcase peaks (S13)
helpers/run-state/    RunState storeroom facade + checkpoint hydrate (S11-RS)
helpers/heartbeat/    Soft emit + durable heartbeat checkpoints (S11-HEART)
helpers/replate/      Approve-plan → new execute decision, scopes ⊆ plan (S10-REPLATE)
helpers/mcp/          attach/revoke mid-run (§16)
helpers/grant/        scopesFromVerdict
helpers/plan/         when-to-run 3A + hollow reject + PlanningInput map + telemetry
helpers/reliability/  task size slice, promotion, labelled outcomes
helpers/plan-discovery/ readonly discovery pump + quality floor (S3A-DISCOVER)
helpers/turn/         after_tool / on_budget hub + settle+ToolCallCache (S11-LOOP)
helpers/routes/       job-card bodies
helpers/rails/        soft nudges (never suspend)
helpers/tool-journal/ append / settle / idempotency
tools/                grant enforce + toModelToolSurface
adapters/             composeRuntime + PC/enrich ports + shell wrap
```

## Three layers (S10)

1. **Soft rails** (`helpers/rails`) — nudges only; never checkpoint.
2. **Gates** (`helpers/gates`) — `evaluateGates(phase)` → `applyGate` sole I/O.
3. **Resume** (`helpers/gates/resume`) — pure `ResumePlan`; flow executes.

## Enrich / Briefcase (S11)

`enrichContext` builds a typed `ContextBundle` (cacheClass per slice).
When `deps.enrich` ports are set, `enrichContextWithRetrieval` pulls skills /
memory / repo via module adapters (pump never reimplements retrieval).
`prioritizeOmissions` trims against `WindowPolicy` section shares (drop order
table-driven). `packTurn` layouts stable → semi → volatile and marks
capability-based cache breakpoints; tools ⊆ `toModelToolSurface(grant)`.
When `deps.promptConstruction` is set (default via `composeRuntime`), the turn
loop uses `buildBriefcaseViaPC` → PromptConstructionPipeline (still ⊆ grant).

Plan 3A discovery: `shouldRunDiscoveryPass` → temp TaskList →
`runDiscoveryPass` (readonly grant + optional tool peeks) →
`PlanningPipeline.compileDiscovery` → quality floor → plan draft →
`emitPlanPhaseTelemetry`.
Approved-plan Build keeps `planArtifact` and materializes the plan phase desk
before tools run. Fast-path seeding is only for execute runs that never had a
plan. Promotion may raise `taskSize` after an approved plan, but it keeps that
plan and does not rediscover. Medium/large discovery reads the workspace root.

## TaskList handoff (S13)

One active task. Completing/skipping writes a `TaskHandoffNote` into RunState.
Briefcase peaks = active task + previous handoff (truncated) + plan objective —
not the full handoff history.

## Approval, resume and policy exceptions

- **Resume carries host policy.** `helpers/carry/HostPolicyCarry` records the
  start-time host policy (approval mode, MCP/skill/rule ids, protected paths,
  …) and re-applies it on resume; an explicit `approvalMode` on the resume
  input overrides. A proceed-resume reuses the sealed direction ballot
  (`SealedAssessmentReuse`) instead of re-asking the model.
- **Approval follows what a command does.** Before a program run, the turn loop
  classifies the argv with `classifyCommandRisk` (decision-policy) against the
  host workspace root and consults `COMMAND_RISK_REQUIRES_APPROVAL`:
  Ask-for-approval (`every_mutation`) asks for everything; Approve-for-me
  (`when_required`) runs routine commands and asks for destructive,
  outside-workspace and critical ones; Full access (`never`) also runs
  destructive commands and still asks for outside-workspace and critical ones.
  A cleared `run_command` carries its exact argv as single-call authority, so
  the granted-prefix list is not asked again; a cleared command a read-only tool
  refused is run once through `run_command` (`SettleCallWithRiskClearance`).
  The approval card names the reason (`commandRisk.detail`). File deletes and
  renames use the same `destructive` column.
- **Ask instead of deny.** A command refused as `command_not_allowed` /
  `command_injection` whose class requires approval in the current mode
  suspends as `mutation_approval_required` (`policyException` on the pending
  approval). Approving settles exactly that argv through
  `grant.approvedCommands`, logs the executed tool events, and remembers
  that exact argv for the rest of the run so the same command is not gated
  again. A different argv, or a denied command, stays gated.
- **Declining continues the run.** A rejected mutation approval becomes the
  call's tool result (`denied_by_user`, `SettleDeniedMutationOnResume`) and the
  turn loop continues from the saved conversation; with none saved, the run
  ends `cancelled`.
- **Clarification card.** Every `clarification_required` pause forwards context, one recommended option first, remaining options, and host-owned custom input last. After `maxClarifySuspends` (2), runtime assumes the recommended option and continues. A remaining hollow-plan pause uses the ask and observed files instead of process chips.
  The prompt and every context line are clamped to the result schema's limits
  (`ClarificationLimits`), and the hollow-plan card quotes a short form of the
  ask, so a long ask never fails result validation. Unattended origins
  (`origin` passes through `AdaptHostStartToRuntime`) assume the recommended
  option for an internal hollow plan instead of waiting; a visible plan keeps
  the clean clarification stop.
- **Hollow plan retry.** The internal hollow-plan retry runs before any
  after-plan gate (one checkpoint, no spent clarify suspend). The rejection is
  stored as `planHollowRejection` and passed to planning as `priorRejection`,
  so the retry prompt names why the first plan was refused. Every plan pass
  emits `stage_completed` stage `plan_ready`; a refused pass carries
  `planRejection {reasonCode, qualityCodes, concreteTargets}`. A step that
  names a package-manager mutation or a concrete `write` path counts as
  concrete, so command-only tasks plan.
- **Suspension rationale.** A clarification suspension's rationale is the
  question itself, so logs show what was asked.
- **Superseded failures.** A failed test command stops counting once a later
  run of the same command, a package-wide run, or a run containing all of its
  arguments passes.
- A refused `run_readonly_command` escalates the same way, but the approved
  call runs through `run_command` (`PolicyException.toolId`) with a single-call
  grant, so a read-only route is never a dead end.
- **Scratch cleanup.** Files and root entries created during the run
  (`RunCreatedPaths`, `ObserveWorkspaceRoot`) and anything beneath them may be
  deleted without asking. Nested files a command writes under an existing
  directory count as run-created when they were born after the run started.
- **Environment refusals.** A failed command (non-zero or no exit status)
  whose output matches the verification module's
  `ENVIRONMENT_FAILURE_SIGNATURES` (OS permission, sandbox, missing program,
  unreachable local service, browser or device runtime that would not start)
  is recorded as `environmentDenied`; a verify row then rejects with
  `outcome_rejected_environment_limited`, directing the agent to report
  `blocked` rather than retry variants.
- **Environment-limited Verify.** When the agent reports `blocked` on a Verify
  row whose command the environment refused (or the same refused claim stalls),
  the blocker is `environment_limited:<kind>` with an `environment {kind, line,
  command}` record, and the row plus every pending Verify row in the same phase
  that needs the same command, script, or live runtime is marked
  `blockedBy: "environment"` in one step (`EnvironmentLimitedBlock`). Those rows
  are terminal: with nothing else open the run ends `completed`, finish scores
  their commands as `environment` (`checks_unavailable`), and the closeout says
  `Not verified: <cmd> could not run here (environment)`. Continue never
  reopens them; it moves to the next pending row.
- **Verify approval budget.** While the active row needs Verify evidence, the
  third approval ask for a command outside the workspace with no new passing
  run in between does not suspend; the row is recorded environment-limited
  (`verify_approval_budget_exhausted`, `VerifyApprovalBudget`,
  `SuspendForCommandApproval`).
- **Missing verify evidence names every command.** `outcome_rejected_verify_missing`
  guidance names the active row's command and every other runnable command the
  phase declares that has no passing run yet, each with its expected exit and
  output. Prose `Check: …` text is never presented as a command. When the exit
  matched but the expected text is missing, it says so once.
- **Rejected calls keep their reason.** A rejected tool's message is kept as
  `output.issues` ahead of any attached `currentContent`, so the model sees why
  (it used to see only the reason code). The `tool_completed` preview of a
  failed call reads `<reason>: <first line of the message> · patch N/M path:line
  old="…" new="…"`. Repeated failures are guarded per run by
  `helpers/tool-recovery/RepeatedToolFailures`: re-read guidance after two
  rejected edits on one file, and `tool_repeat_identical_failure` for a third
  identical failing command with nothing changed in between.
- **Re-verify after an edit.** The workspace changing after an earlier verify
  pass (`verify_invalidated_after_mutate`) no longer leaves the run stale when
  this pass's runner ran real checks on the current tree and reached a pass or
  a failure: that verdict stands (`verify_rerun_after_mutate`). An inline,
  unavailable or check-less runner keeps `stale_state_risk`.
- **Identical reruns are not requested again** (`helpers/campaign/IdenticalVerifyRerun`).
  A `verify_missing` rejection records the declared command's latest run (exit
  code, output, mutation count). When the next rejection sees a newer run with
  the same exit code and output and no edit in between, settle stops asking
  (`settle_verify_identical_rerun`). If the exit code matched and the expected
  text was never seen in any recorded output and no Change step writes it, the
  expectation is dropped from the row and the plan (so finish agrees) and the
  row settles on the exit code (`settle_verify_expect_output_unobserved_waived`);
  otherwise the row is blocked and the run stops. A different exit code or an
  edit in between is judged normally.
- **Commands stopped at their limit.** A command that produced no exit status
  is still recorded (`exitCode: null`); a verify row whose own command did
  that rejects with `outcome_rejected_verify_timed_out`, directing the agent to
  run a narrower form or report `blocked` instead of repeating the same line.
- **Results survive approval resumes.** Per-call tool summaries (command,
  exit code, output excerpt) persist with the tool journal (`ToolSummariesStore`),
  and a call approved on resume replaces its `pending_approval` summary with the
  real result, so finish scores a declared command run before or after a pause.
- **Declared verify results.** Recorded command runs keep a stdout/stderr
  excerpt long enough for CLI tables and expected substrings. Finish and
  auto-settle score `expectOutput` against that same command excerpt. The
  compact journal preview stays a first-line UI hint and is not the finish
  verify body. Auto-settle and `record_phase_outcome` use the active row's
  `expectedExit` (default 0) and optional `expectOutput`. A declared non-zero
  expected exit can settle; an omitted expected exit still requires exit 0.
- **`record_phase_outcome` arguments.** The claim is coerced against its schema
  before validation (`coerceArgumentsToSchema` from tool-runtime), so an
  `unchanged` list sent as a JSON string is accepted and the result carries
  `tool_args_json_string_coerced`. `verifiedBy` accepts any command a row's
  `verify` can declare (same 1,000-character cap).
- **Tools close when the campaign settles.** Once every row of a non-empty
  task list is settled (environment-limited rows count; a row blocked on the
  user does not), `offerTurnLoopTools` offers no tools. Tool calls the model
  still returns are dropped with `turn_loop_tools_closed_after_campaign`, and
  the loop ends through its normal no-tool-call path instead of re-running
  finished checks.
- **Cancel checkpoint.** A cancelled execute run saves a heartbeat of the live
  desk so Continue resumes the unfinished phase instead of replanting phase 1.
- **Executed argv journal.** Command recording and session-log summaries prefer
  the argv the tool actually executed after preflight normalization. A model
  `command` string alias is still accepted; the journal stores the executed
  argv line so verify matching uses that line.
- **Tests in pipeline verification.** Execute decisions start from
  `diagnostics` + `diff_review`. `selectVerificationPolicy` adds `tests` when the
  changed paths' class runs tests (logic, api, unknown — not docs, types or
  config) and a catalog project has `testRoots` and a test script that is not a
  placeholder or a browser/device suite (`verify_select_class_requires_tests`).
  The verification module then runs that project's test script; without a test
  script the evidence is satisfied by build or typecheck as before.
- **Planning input catalog.** `buildPlanningInputFromRuntime` passes the pack's
  catalog projects to planning as `workspaceProjects` (root and focus owners
  first, up to 8 projects and 24 scripts each).
- **Finish stamp.** Execute finish scores the recorded command journal against
  declared plan verify commands and their expected results. A missing declared
  command stamps `implemented_unverified` / `checks_unavailable`. A declared
  command that missed its expected result stamps `checks_failed`. Finish does
  not re-run plan commands. With no plan, a failed recorded verify-shaped
  command such as `pnpm typecheck` still blocks `verified_success`. Diagnostics
  and diff remain the pipeline checks. A declared command whose latest run the
  environment refused scores as unavailable, not failed
  (`agentVerifyEnvironmentLimited`), and stamps `checks_unavailable` with the
  warning `verify_environment_limited`.
- **Honest closeout.** The campaign ending says `Verified:` only for a recorded
  pass, `Not verified: <cmd> could not run here (environment)` for an
  environment-limited run, `Verification failed: <cmd>` for a failed check, and
  `Not verified this run.` otherwise. Changed files past the first eight are
  counted (`and N more`). Open titles include blocked rows with their blocker.
  When the verdict is not a pass and the model's own prose claims success
  (verification `findCloseoutClaims`: "verified", "tests pass", "complete and
  working", ...), one line is appended quoting the claim:
  `Not verified: the answer above says "<phrase>", but <reason>.`; the run
  result carries `closeout_claim_corrected`. The model's text is kept as written.
- **Objective path checks.** Finish checks paths the ask says to remove or
  create. A plan step adds a check only for a path it owns (its `write` /
  `targetRefs`) and only when its text ties the move or removal to that path.
  A read-only step (empty `write`) adds none, so "errors must be gone" never
  demands deleting a Verify step's targets. A run that still fails these checks
  ends `failed` with `objective_verify_failed` and a failure message naming the
  paths.
- **Focus paths.** Orient takes a path from the ask when it names a file
  (letter-led extension), is marked (`@`, `./`, trailing `/`), nests at least
  three segments, or matches a catalog project / test root / pinned path. Prose
  pairs such as `pass/fail` and abbreviations such as `e.g.` are not focus.
- **Execute pack.** The pack lists MCP capabilities only; execute-time skills
  come from enrichment, so plan-time skill ids are not repeated there.
- **Cached reads are inspection.** A read answered from the tool cache still
  records the path as read for the active task row.
- **Stopping during an approved call.** If the host aborts while the approved
  call is running, the resume ends `cancelled`
  (`runtime_resume_cancelled_during_approved_call`), not as a completed or
  failed run.

## Live command output and cancellation

While a command runs, `ProcessPort` reports stdout/stderr through
`onOutput`. The turn loop relays it as `tool_output` run events
(`helpers/events/ToolOutputRelay.ts`): chunks are coalesced (~120 ms), each event
carries at most 4,000 characters, and one call streams at most 64,000
characters before a final `truncated` event. The complete bounded result still
reaches the model through the normal tool result; `tool_output` is display only
and is not written to session logs.

The run's abort signal is passed to every tool call, so cancelling a run ends a
command that is still running (the whole process tree is killed).

## Tool event effect

`tool_started` and `tool_completed` carry an optional `effect`
(`none | read | mutate | process | external`) from `classifyToolEffect`, so
hosts can tell command runs apart from reads and edits without matching tool
names. Hosts that omit it remain valid.

## Run diagnostics on events

Diagnostics ride as optional fields on existing events, never as `warning`
events (hosts show warnings as failures):

- `decision_made.direction`: the routing ballot's intent, `fallback: true` when
  the model ballot was unreadable and the deterministic vote decided, and the
  `assess_*` plus ballot reason codes.
- `model_turn.messageCount`, `compactionPressure`, `compactionStages`: request
  size and which compaction stages ran before the call.
- `verification_completed.runnerStatus`, `runnerReasonCodes`, `declaredChecks`:
  the verify runner's own verdict and, for each declared verify command, its
  expected exit and output, actual exit, outcome (`met`, `not_run`,
  `wrong_exit`, `missing_output`, `environment`, `leftover`), and output tail.
  The same `declaredChecks` are on `RuntimeRunResult.verify`.
- `verification_completed.checks`: each check the verify runner executed
  (`checkId`, `kind`, `outcome`, `summary` clamped to 500 characters, with
  `truncated: true` when one was cut). Copied from `RuntimeRunResult.verify.checks`.
- `stage_completed.discoveryStop` (stage `discovery`): the dig stop code and
  model turns, e.g. `discovery_dig_verdict_stable` after 4 turns.

**One verify verdict.** `helpers/verify/ResolveRunVerifyVerdict` decides the
status and reason code of `verification_completed` and the closeout's
"Verified" line from the same inputs (runner status, declared-command outcome,
invalidated, inline stub). A runner `failed`, `blocked`, `repair_requested` or
`repair_capped` is `checks_failed`; a declared-command pass stands in only when
the runner reported neither a pass nor a failure; a declared-command failure
always wins. Runner reason code `residual_out_of_scope_preexisting` adds the
warning `verify_preexisting_out_of_scope`.

`node scripts/analyze-run-events.mjs <session.jsonl> [--json] [--strict]`
prints the model and engine build of each run (`runIdentities`, from the host's
`run_start` fields), tokens, cache hits, largest request, compacted turns, routes, the verify
verdict with declared command outcomes, identical tool calls repeated in a
loop, and a HEALTH section of pass/fail checks (`helpers/diagnostics/RunHealthChecks`):

| Check | Fails when |
| --- | --- |
| `declared_met_but_unverified` | every declared check is `met` but the verdict is not `verified_success` (stale verdicts excepted) |
| `closeout_contradicts_verdict` | a run's final answer makes a success claim from the verification claim table (negated claims and labels such as `Verified: Failed` excluded) while that run's verdict is not `verified_success` and no correction line follows |
| `discovery_hit_cap` | a `discoveryStop.reasonCode` ends in `_cap` |
| `tool_loop` | an identical non-edit call, with a summary that names more than the tool, ran 5+ times |
| `runner_mislabel` | runner `repair_*` reported as `no_applicable_checks` |

`--strict` exits 1 when any check fails.

## Resuming an approved command

An approved policy-exception command runs once on resume under a single-call
grant that carries both `process_execute` and `workspace_write`, so it executes
whatever route the run was on. Its outcome is always handed back to the model
as the tool result and the turn loop continues: a timeout shows the partial
output, a refusal shows the reason, and the model reports it. A run fails on
resume only when there is no conversation to continue; then
`RuntimeRunResult.failure { code, message }` explains why and the bridge exposes
it as `AgentRunResult.error`. The approval summary is clamped to
`PENDING_APPROVAL_SUMMARY_MAX_CHARS`; the full call stays in `arguments`.

## Storeroom (S11-RS)

`RunState` wraps `StoreManager` for the live visit inventory. Checkpoints embed
`storeSnapshot` via `buildCheckpointFromRunState`; resume uses
`hydrateRunStateFromCheckpoint`. See `helpers/run-state/README.md` for A–E
lost-context handling. Mid-run MCP: `applyMcpMidRun` / `applyMcpMidRunToRunState`.

## Host wiring

`prepareStartInput` gathers `runtimeSituation` for all hosts. Orient + Decide
consume it. Widen grants only via registered upgrade plates (`upgradePlateId`).

## Glossary (S3A)

| Term | Meaning |
|---|---|
| **mode** | Host interaction posture: `ask` / `plan` / `agent` |
| **route** | Job card from DecisionPolicy (`execute`, `plan`, `diagnose`, …) — not a nested engine |
| **planGate** | Whether execute must pause for plan approval (`none` \| `required_before_execute`) |
| **suspend** | Hub gate only — `evaluateGates` → `applyGate` (checkpoint). Soft rails never suspend |
| **steer** | Edit `PlanArtifact` without full rediscovery (`steerPlanArtifact`); rediscover only if targets invalidate |
| **replate** | On plan approve, mint a new execute decision with scopes ⊆ plan write targets |
| **windowBand** | `compact` / `standard` / `wide` from host `contextWindowTokens` (SSOT); plan vs execute budget split |

## Status

P8 + S1–S3A + enrichmentTail/toolFinish thin + executeStart early-pipeline thin +
pinDiscoveryPass thin + skills/evidence-rail/mutation-cache + residual helpers
pile + leaked-tool-markup recover + budgets/window-policy + preflight +
context-focus + tool-recovery + clarification + verify repair/critique +
output-truncation recovery + loop-turn + tool-serialize + planningContext +
run-evidence + established-facts + decideVerificationGate + compaction ladder +
session-control evacuate + residual engine evacuate closed + execution-seed +
soft loop-rails + plan/shaped-discovery + §10.3 + S10/S11/S12/S13 + S2C/S2-RU
live. Intentional engine-local: applyPostPlanTaskListGate +
refreshMemoryFactsForCompaction. Optional next: thin remaining fat pipeline
(`advanceAfterToolSettle` / `modelLoop` / `settleTools` / …).
