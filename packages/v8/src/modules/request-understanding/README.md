# Request Understanding

The interpreter: it reads the clean request and works out what the user wants and how big the task is.

## Does
- Extracts messages and builds an evidence pack from the request and repository signals.
- Prefers assessment ballot (`assessDirection` / `understandViaAssessment`) without RuleIntent dual scores; legacy dual-path `understand()` still available.
- Analyzes the task (size, clarity, targets) and can recommend clarification. Officer clarification questions may include 1–2 context findings and 2–4 options with exactly one recommended choice; mapping copies those options into `intent.clarification`.
- Leaves `taskBand` unset when the officer omitted size and stamps `taskBandSource: default`. Deterministic fallback also stamps `default` instead of inventing an officer band. Runtime must not treat that default as small.
- Treats a bare pasted diagnostics list as a fix request (`rules/PastedDiagnosticsPolicy`): in Agent mode, when at least 60% of counted lines are diagnostic lines (`path:line[:col]` / `path(line,col)`, error codes, stack frames, `Error:` / `FAILED` headers; indented continuations count, layout rules and gutters don't) and the user's own lines ask no question and give no read-only or analyze instruction, the ballot becomes `bugfix` / `act` with `direction_pasted_diagnostics_act`. The deterministic fallback applies it first; after an officer vote it moves only diagnose/question/review/audit/trace/unclear readings, non-act interaction, or a clarification pause, and keeps the officer's size. "Why…", Ask and Plan mode, and prose quoting one error keep their reading.
- Reads the officer ballot past `<think>` blocks (including text before a bare `</think>`), every fenced block, and thinking prose with stray quotes or braces (each `{` is scanned with fresh string state; the last complete object naming `primaryTaskIntent` wins). Keys the strict ballot schema does not know (for example `notes`) are dropped at any depth and the ballot kept (`assess_ballot_unknown_keys_dropped`); other invalid values still fail. An unreadable or invalid reply gets one stricter retry (`assess_llm_retry`) before the deterministic fallback (`assess_llm_fallback_deterministic`). The runtime sends the officer call with thinking off.
- Never grants authority.

## Contract
Works on a contract: validated input in → pipeline/steps → validated output out. Reason codes explain outcomes.

**Input:** the normalized `UserRequestEnvelope` (as `RequestUnderstandingPipelineInput`).
**Output:** `RequestUnderstandingResult` — `intent` (status accepted | clarification_required, classification, scores), `taskAnalysis`, optional `evidence`.
**Pipeline:** `RequestUnderstandingPipeline` stages: `1-extract-messages` → `2-build-evidence` → `3-classify-intent` → `4-analyze-task` → `5-finalize-result`
**Ports we offer / need:** needs an `LlmPort` (constructor argument) for the Officer; offers `RuleIntentClassifierPort` and `LlmIntentClassifierPort`, fulfilled by default adapters (rule and LLM classifiers) and replaceable through dependencies. Optional `ModuleLoggerPort`.

**S2 path:** prefer `assessDirection` / `understandViaAssessment` (or `understand(..., { useAssessmentBallot: true })`) — SituationPack-shaped ballot with no RuleIntent dual scores. Legacy dual-path `understand()` remains for engine callers until flipped.

## Dependencies
**Upstream (this module uses):** request-intake (envelope), model-gateway (`LlmPort`), repository-state, window-budget.
**Downstream (who uses this):** decision-policy, planning, skills, and the engine (start pipeline, composition).

## How to use
```ts
import { RequestUnderstandingPipeline } from "@mitii/v8/modules/request-understanding";

const understanding = new RequestUnderstandingPipeline(llmPort);
const result = await understanding.understand(envelope);
```

## Example
Input (illustrative, abbreviated):
```json
{ "mode": "agent", "message": "Fix the null crash in src/LoginForm.tsx", "referencedArtifacts": [{ "path": "src/LoginForm.tsx" }] }
```
Output (illustrative, abbreviated):
```json
{ "intent": { "status": "accepted", "classification": { "primaryIntent": "bugfix" } }, "taskAnalysis": { "size": "small" } }
```

## Non-responsibilities
Does not choose routes or grants (decision-policy), run plans, or index the repository.
