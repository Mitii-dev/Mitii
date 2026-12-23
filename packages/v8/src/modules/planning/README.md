# Planning

The planner: it turns evidence into a clear, step-by-step `PlanArtifact` when a plan is needed.

## Does
- Validates input and blocks when planning depth is `none`.
- Picks a strategy with fixed rules (`follow_evidence`, `discover_and_plan`, `plan_from_ask`, `clarify`) — no strategy LLM. In `mode=plan`, soft unclear/ambiguous does **not** force `clarify`; research runs first.
- **D17:** Hard A/B/C chips only for true multi-outcome fork language. Soft unclear digs first. Dig research leftover gaps stay on `discoveryReadiness` (not user `openQuestions` / evidence-gap clarify). Concrete drafted plans never bounce to “read cases/” clarify.
- Drafts a deterministic skeleton from evidence, discovery brief, and skills.
- Optionally uses one LLM draft call plus at most one corrective call (quality, extend, or improvise — never a third pass) to draft Change + Verify steps, or one call to write clarify options (with a deterministic fallback). Internal, visible, and Plan-mode drafts share the 12k output budget, reasoning, and quality bars. Large tasks draft an outline first; each phase is detailed when it starts, and a truncated phase retries that phase only. Plan-mode draft thinking effort defaults to `medium` (`PLAN_DRAFT_REASONING_EFFORT`) and can be lowered per call.
- Checks concreteness, applies working sets, and (agent/internal only) compacts the plan to a soft prompt budget.
- Plan mode keeps the durable `.mitii/plans` MD full-fidelity — soft window budgets do not truncate step prose.
- Saved MD uses a short title, Overview / Findings / **Rules** / **Proposed target structure** / **Output shape** / **Phases** / **Out of scope**, a Mermaid **Flow** only when the diagram branches, and a **Verification matrix** whose concern labels name what each command proves. Discovery progress stays off the finished plan.
- Research/migration drafts prefer observed on-disk layout + existing packages; `findings[]` / `proposedStructure` / `verificationCommands` come from dig evidence — no invented `packages/*` or `cases/<id>/` trees.
- Discovery briefs keep bounded file excerpts, directory listings, and observed facts (scripts, commands, flags, emitted fields, nearby tests). Drafts cite those excerpts. Grounding rejects deferred decisions and contracts that omit observed identity fields when excerpts exist. Compile keeps at most 40 file reads and prefers sampled records when discovery exceeds that cap.
- Planning helpers exposed for discovery: `retainDiscoveryExcerpt`, `collectObservedFacts`, `inspectPackageScripts`, `listObservedTests`, `extractImportPaths`.
- Drafts sample record values, bind identity fields to observed values, inventory listings, and keep data-file excerpts. Grounding rejects invented flags, prose verification commands, unobserved cited paths, and identity examples that omit sampled ids.
- Step `write` lists are narrowed through the optional `PlanningWriteTargetPort`: paths the workspace's own `.gitignore` / `.mitiiignore` marks as ignored (generated output) stay in `targetRefs` as scope and leave `write`, so a phase can settle on files the agent actually edits. An explicit empty `write` is kept. A missing or failing port leaves the authored lists unchanged.
- A finished plan writes compact typed plan facts through the runtime memory commit port, including objective, layout, rules, constraints, and commands. Discovery inventories and per-step write dumps stay out of durable memory. Later plans recall those facts by type, tags, and claim key, plus bounded repository-context notes. Recalled facts and context notes are clipped to the planning input length before drafting.
- Discovery reads unread data samples and tests, records current command behavior, and selects verification check kinds from declared project commands. Import edges become impact reports when a repository graph is not available.
- Draft readiness requires concrete Change + Verify with real commands; layout/canonicalize asks never scaffold-remap into a new `packages/*` tree. Phase-prefixed Change intents (or mermaid Phase N labels) materialize as Phase 1–N + Verify instead of one flat Change bucket.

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
`discovery_sample_read`). `compileDiscoveryBrief` never promotes them to change
surfaces unless the ask named the path, and `applyDiscoveredPlanDraft` never
backfills steps whose provenance is survey-only.
