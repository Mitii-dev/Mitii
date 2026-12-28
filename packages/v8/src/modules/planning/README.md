# Planning

The planner: it turns evidence into a clear, step-by-step `PlanArtifact` when a plan is needed.

## Does
- Validates input and blocks when planning depth is `none`.
- Picks a strategy with fixed rules (`follow_evidence`, `discover_and_plan`, `plan_from_ask`, `clarify`) — no strategy LLM. In `mode=plan`, soft unclear/ambiguous does **not** force `clarify`; research runs first.
- **D17:** Hard A/B/C chips only for true multi-outcome fork language. Soft unclear digs first. Dig research leftover gaps stay on `discoveryReadiness` (not user `openQuestions` / evidence-gap clarify). Concrete drafted plans never bounce to “read cases/” clarify. A clear single-outcome ask keeps discovery Change surfaces after a failed or truncated model draft instead of stamping generic open questions.
- Drafts a deterministic skeleton from evidence, discovery brief, and skills. Plan-mode and visible drafts use `planning-visible` and inject the Artifact contract plus the matching small/medium/large depth. Depth limits plan shape, not step detail: every Change step still names path, current behavior, exact edit, preserve, `write`, `mustRead`, and done-when. Agent-internal drafts use `agent-internal-planning` with the same step contract and a short list. Fast track skips the plan draft and uses `agent-fast-track` at execute. Playbook essays stay out of the draft prompt.
- Optionally uses one LLM draft call plus at most one corrective call (quality, extend, or improvise — never a third quality pass) to draft Change + Verify steps, or one call to write clarify options (with a deterministic fallback). Plan-clarify prompts receive the clarification playbook so drafts mark one recommended scope. Agent-internal drafts reserve 1,024 thinking tokens and 12,000 JSON tokens. Plan-mode and visible drafts reserve 4,096 thinking tokens and 16,000 JSON tokens. Quality bars stay shared. The draft prompt asks for `write` / `mustRead` and Verify command plus expected result, and caps step prose so a medium plan fits that budget. Change steps that name a file to create or edit cannot leave `write` empty. Verify prefers a focused declared command that can run here over a full browser, device, or package-wide suite, and does not declare a package-wide command that already fails on untouched files. A verify that expects a missing generated report does not sit after another declared command that writes that report unless the expected result allows the file to exist. When the ask names a class of existing files, the write set includes every observed member. Draft JSON is taken from assistant content only. Coerce copies `write`, `mustRead`, `verification`, `expectedExit`, and `expectOutput` when present. A truncated draft retries once with lower thinking effort, or continues partial JSON. Complete Change+Verify steps recovered from a truncated retry may ship when they already meet the draft-ready bar. Recovery keeps a closed `verificationCommands` list, and a Verify step may declare its command on `verification`. Medium and large tasks take the same full discovered-plan draft. If that retry still truncates without a ready draft, planning recovers an outline from discovered files and keeps the named phases; each recovered outline phase is detailed when it starts, and a truncated phase retries that phase only. Detailing keeps outline write files that a detailed step omitted, and execute rematerializes the live desk onto the new step ids. Plan-mode draft thinking effort defaults to `medium` (`PLAN_DRAFT_REASONING_EFFORT`) and can be lowered per call. Structured planning skills supply the Artifact contract, not skeleton phase rows.
- Checks concreteness, applies working sets, and (agent/internal only) compacts the plan to a soft prompt budget.
- Plan mode keeps the durable `.mitii/plans` MD full-fidelity — soft window budgets do not truncate step prose.
- Saved MD uses a short title, Overview / Findings / **Rules** / **Proposed target structure** / **Output shape** / **Phases** / **Out of scope**, a Mermaid **Flow** only when the diagram branches, and a **Verification matrix** whose concern labels name what each command proves. Discovery progress stays off the finished plan.
- Research/migration drafts prefer observed on-disk layout + existing packages; `findings[]` / `proposedStructure` / `verificationCommands` come from dig evidence — no invented `packages/*` or `cases/<id>/` trees.
- Discovery briefs keep bounded file excerpts, directory listings, and observed facts (scripts, commands, flags, emitted fields, nearby tests). Drafts cite those excerpts. Grounding rejects deferred decisions and contracts that omit observed identity fields when excerpts exist. Compile keeps at most 40 file reads and prefers sampled records when discovery exceeds that cap.
- Planning helpers exposed for discovery: `retainDiscoveryExcerpt`, `collectObservedFacts`, `inspectPackageScripts`, `listObservedTests`, `extractImportPaths`.
- Drafts sample record values from data files, bind identity fields to observed values, inventory listings, and keep data-file excerpts. Lockfiles, type annotations, and raw `path field=value` dumps stay out of user-facing findings. Grounding rejects invented flags, prose verification commands, unobserved cited paths, and identity examples that omit sampled ids.
- Step `write` lists are narrowed through the optional `PlanningWriteTargetPort`: paths the workspace's own `.gitignore` / `.mitiiignore` marks as ignored (generated output) stay in `targetRefs` as scope and leave `write`, so a phase can settle on files the agent actually edits. An explicit empty `write` is kept. A missing or failing port leaves the authored lists unchanged. Constraint-excluded paths are stripped from `write`, `targetRefs`, and `mustRead`; mixed Change steps survive with only allowed write paths. Verify steps keep scope on `targetRefs` and use `write: []`.
- Draft write paths are never truncated. `PLAN_STEP_PATH_LIMITS` sets per-step list sizes (write 16, targetRefs 32, mustRead 8). A Change step with more writes becomes consecutive `(part k/n)` steps of the same phase, and the step's own check stays on its last part. On the draft path, steps past the phase step limit move into following `(continued)` phases, and later phases are repointed to depend on the last one. Phase detail during execute splits steps inside the detailed phase only and never adds phases. Plan JSON calls (outline, phase detail) ask for reasoning off and read the answer from assistant content only.
- Verify steps may declare `verification` (the command), optional `expectedExit` (default 0), and optional `expectOutput`. Materialized Verify success criteria require each declared verify step to meet its expected result. A Verify step whose only command is dropped as unsound is removed; a Verify phase keeps at least one step.
- A Verify check that starts a live browser or device runtime (a Verify step's command or a `verification.commands` entry, matched by the verification module's `EXTERNAL_RUNTIME_RUNNERS`, following package scripts up to three hops) moves to `verification.manualQa` as "Run `<cmd>` where a browser/device is available" and leaves `verification.commands` and the Verify steps, but only when the plan declares another runnable check in either place. As the only check it stays, and run-time evidence reports it as not verified when its environment refuses it. A command that runs a file the plan itself writes is treated the same way when the writing step names a runner or runner config, or the plan writes a runner config (`EXTERNAL_RUNTIME_CONFIGS`). A package script the plan itself adds (a `"name": "command"` pair in the text of a step that writes or targets `package.json`, `planDefinedScripts`) is followed the same way when the observed manifest has no script of that name, so `npm run test:profile -- smoke desktop` reaches the profile runner the plan writes next to its `wdio.*.conf.ts`. A command that only lists or describes checks (`isNonLaunchingCommand`: `--list`, `--dry-run`, `--help`, `--version`, or a lone `list` / `help` after `--`) is never demoted. A Verify phase whose every step was demoted keeps one row without its command.
- A step counts as concrete when it names concrete `targetRefs`, a concrete `write` path, or a package-manager mutation in its intent or action (`PACKAGE_MANAGER_MUTATIONS`: `npm install`, `pnpm add`, `pip install`, `cargo add`, `go get`, …; flags may sit before the subcommand), so a command-only task such as "install X at version Y" is not a hollow plan. `isConcretePlanStep` / `namesPackageManagerMutation` are exported for the runtime hollow check. The outline fallback keeps such a phase even with no files.
- `PlanningInput.priorRejection {reasonCode, qualityCodes, concreteTargets?}` carries why the previous plan pass was refused. The discovered-plan and outline prompts then append a `<plan_rejection trust="engine">` block with the reason, a concrete-step hint, and hints matched from `PLAN_REJECTION_HINTS`, so the retry prompt differs from the first.
- Step paths drop in-file locators (`package.json#scripts`, `src/a.ts:12`, `:12:3`, `:12-20`) before allowlisting and deduplication, so the file stays on the plan instead of being filtered out.
- Script invocations use the repo's package manager: a declared `packageManager`, then a lockfile that discovery read, listed, or targeted, then a runner the ask names, then `DEFAULT_PACKAGE_MANAGER` (`npm`). Discovery hints and declared-script rewrites share this choice.
- A discovery hint joins the matrix through a Verify step only when the step names that command whole (followed by end of text, whitespace, a backtick, or a quote): `pnpm test` is not named by `pnpm test:smoke`.
- The fallback plan (no model draft) has one read-only Verify step (`write: []`). Discovered commands are listed as candidates in its text, and none is bound as the step's `verification`.
- `observedCommandOutputs` (optional input, up to 16 runs of `{ command, output ≤ 4,000 chars, exitCode? }`) is real output the engine recorded earlier in the run. `validatePlan` keeps a step's `expectOutput` only when that text is grounded: seen in recorded output, build evidence, discovery excerpts or facts, or repository notes; written by a Change step of the plan (its intent or action, not its claimed outcome); or stated in the ask. Otherwise the expectation is dropped, the exit code stays the proof, and the plan records `plan_verify_expect_output_unobserved_dropped` with a warning naming the commands. Matching ignores case and spacing.
- `workspaceProjects` (optional input) is the engine's catalog: each project's workspace-relative `id`, `packageManager`, declared `scripts` (up to 24), and `testRoots` (test folders that exist on disk). The discovered-plan prompt renders it as a `<workspace_catalog trust="engine">` block, so the draft cannot claim "no tests" because discovery happened not to read the test folder, and is told that a build proves compilation, not behavior.
- A plan that changes code (anything but `.md/.mdx/.txt/.rst/.adoc`) in a project with tests (catalog `testRoots`, or test files discovery listed under the project) and a runnable test script gets that script as a Verify step and a `verification.commands` entry (`addDeclaredTestVerify`, reason code `plan_verify_declared_tests_added`). The owning project is the nearest catalog root of a changed path. `test` is preferred over `test:*` scripts; placeholder (`no test specified`), watch-mode, and live browser/device scripts are skipped. Nothing is added when the plan already declares a test command, and clarify plans are untouched. The command is `<pm> test` at the root (`bun run test` for bun) and `<pm> --prefix|--dir|--cwd <root> …` for a member.
- `verification.commands` starts from the draft list. Discovery hint commands join only when a Verify step already names them, or when the draft listed none. Unused runner/start scripts stay out of the matrix. Commands that never exit on their own (dev servers, watchers, previews, report viewers such as `pnpm dev`, `npm start`, `*:watch`, `*:open`, `--watch`) are dropped from the matrix and from step `verification`.
- A truncated draft with no content at all (thinking spent the whole budget) retries with thinking off; a partial draft retries with low effort. The outline fallback asks for one concrete `action` per phase so recovered steps name the change instead of a generic stub. Lazy phase detail for Verify receives the plan's surviving `verificationCommands` and must pick from them.
- A finished plan writes compact typed plan facts through the runtime memory commit port, including objective, layout, rules, constraints, and commands. Discovery inventories and per-step write dumps stay out of durable memory. Later plans recall those facts by type, tags, and claim key, plus bounded repository-context notes. Recalled facts and context notes are clipped to the planning input length before drafting.
- Discovery reads unread data samples and tests, records current command behavior, and selects verification check kinds from declared project commands. Import edges become impact reports when a repository graph is not available.
- Draft readiness requires concrete Change + Verify with real commands; layout/canonicalize asks never scaffold-remap into a new `packages/*` tree. Phase-prefixed Change intents (or mermaid Phase N labels) materialize as Phase 1–N + Verify instead of one flat Change bucket. When a draft names more phases than the artifact cap, overflow Change steps merge into the last retained Change phase instead of being dropped. Bare package-manager listings such as `npm run` are not verify commands.

## Contract
Works on a contract: validated input in → pipeline/steps → validated output out. Reason codes explain outcomes.

**Input:** `PlanningInput` (query, mode, route, depths, evidence, optional discovery / build / impact reports, skills, budget, optional `strategyOverride`).
**Output:** `PlanningResult` (`status` validated | compacted | blocked, optional `plan`, strategy, optional `clarifyDraft`, warnings, reason codes, tokens, duration).
**Pipeline:** `PlanningPipeline` stages: `1-resolve-strategy` → `2-draft-skeleton` → `3-apply-discovery-draft` → `4-enforce-discovery-quality` → `5-draft-clarify` → `6-validate-plan` → `7-apply-working-sets` → `8-compact-plan` → `9-finalize-result`
**Ports we offer / need:** optional `PlanningLlmPort` (same shape as `LlmPort`) for discovery and clarify drafts; optional `ModuleLoggerPort`. Adapters under the LLM kind fulfill the port.

## Dependencies
**Upstream (this module uses):** change-impact, decision-policy, model-gateway, repository-state, request-intake, request-understanding, verification.
**Downstream (who uses this):** task-list (plan → checklist) and the engine (plan discovery, start pipeline, composition).

## How to use
```ts
import { PlanningPipeline } from "@mitii/v8/modules/planning";

const planning = new PlanningPipeline({ llm }); // llm is optional
const result = await planning.plan(input);
```

## Example
Input (illustrative, abbreviated):
```json
{ "query": "Add loading state to LoginForm", "mode": "plan", "route": "build", "planningDepth": "standard" }
```
Output (illustrative, abbreviated):
```json
{ "status": "validated", "strategy": "discover_and_plan", "plan": { "steps": [{ "kind": "change", "title": "Update src/LoginForm.tsx" }, { "kind": "verify" }] } }
```

## Campaign attachment
Phases are the heavy units of work. Task-list derives a **live desk for the active phase** only. Hosts use `resolveCampaignSurface` for Fix verification and Build. Clarify skeletons do not become execution rows. Hollow plans do not offer Build.

Optional `plan.capabilities` / `phase.capabilities` (skillIds, mcpIds, helpers) are stamped at draft time and consumed by runtime `getPhase(n)` execute packs — active phase body only; inactive phases stay titles in `fullPhaseIndex`.

## Non-responsibilities
Does not run tools, own run state, approve plans, or decide when discovery runs — the engine owns that orchestration.


## Survey reads are evidence, not edit surfaces

`helpers/DiscoveryEvidenceReasons` names the discovery reads that only survey
the repository (`discovery_root_peek`, `discovery_root_glob`,
`discovery_sample_read`). Focus peeks and import follows
(`discovery_focus_peek`, `discovery_import_follow`) are also evidence-only
unless the ask named that path. `compileDiscoveryBrief` never promotes survey
reads to change surfaces unless the ask named the path.
`applyDiscoveredPlanDraft` never backfills survey, unnamed peek/follow, or
ask-excluded leftover surfaces. When discovery readiness is
`capped_incomplete`, unread peek/glob paths and unnamed follow reads also leave
Change `write` lists. Sampled files that discovery actually opened stay writable.
Empty phases are dropped before the plan is sealed. Only the Verify bucket
clears `write`; materialized labels such as `Tests` stay Change work. The
readiness status stays on the plan. A grounded draft with two or more Change
steps keeps those steps and does not reintroduce omitted skeleton rows. Thin
drafts still backfill real migrate surfaces.
