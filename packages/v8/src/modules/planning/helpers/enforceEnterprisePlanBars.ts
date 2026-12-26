/**
 * W3 / §3.1 — enterprise outline, observed-refs, decision-complete bars.
 * Called from validatePlan for mode=plan / thorough visible seals.
 */

import type {
  PlanArtifact,
  PlanPhase,
  PlanStep,
  PlanStrategyDecision,
  PlanningParsedInput,
  PlanningReasonCode,
} from "../contracts";
import { changeLikePhaseName, isConcretePlanTargetRef } from "./concretePlanTargets";
import { normalizeRepoPathText } from "../../repository-state";

const META_PLAN_ASK =
  /\b(?:produce|write|create|draft|generate)\s+(?:a\s+|an\s+|the\s+)?(?:detailed\s+|build[- ]ready\s+|migration\s+|implementation\s+)?plan\b/i;
const META_PLAN_STEP =
  /\b(?:write|produce|create|draft)\s+(?:a\s+|the\s+)?(?:migration\s+|implementation\s+)?plan\b/i;
const TBD_APPROACH =
  /\b(?:tbd|todo|figure\s+out\s+later|decide\s+later|approach\s+tbd|unknown\s+approach)\b/i;

export type EnterprisePlanBarsResult = {
  plan: PlanArtifact;
  warnings: string[];
  reasonCodes: PlanningReasonCode[];
  ok: boolean;
};

export function enforceEnterprisePlanBars(params: {
  plan: PlanArtifact;
  input: PlanningParsedInput;
  strategy?: PlanStrategyDecision;
}): EnterprisePlanBarsResult {
  const warnings: string[] = [];
  const reasonCodes: PlanningReasonCode[] = [];
  if (params.strategy?.strategy === "clarify") {
    return { plan: params.plan, warnings, reasonCodes, ok: true };
  }
  if (!requiresEnterpriseBars(params.input)) {
    return { plan: params.plan, warnings, reasonCodes, ok: true };
  }

  let plan = params.plan;

  const junk = stripDiscoveryJunkSteps(plan);
  plan = junk.plan;
  warnings.push(...junk.warnings);
  reasonCodes.push(...junk.reasonCodes);

  const meta = detectMetaPlan(plan, params.input.query);
  if (meta.hit) {
    reasonCodes.push("plan_enterprise_meta_plan");
    warnings.push(
      "Plan looks like a meta-plan (asks to produce a plan). Draft must be the concrete Build-ready plan.",
    );
    return { plan, warnings, reasonCodes, ok: false };
  }
  reasonCodes.push("plan_enterprise_outline_ok");

  // Thin / failed discovery keeps open-question plans — do not demand
  // observed Change targetRefs that discovery could not supply.
  const brief = params.input.discoveryBrief;
  const discoveryThin =
    brief != null &&
    (brief.confidence === "low" || brief.proposedChangeSurfaces.length === 0);
  const observed = collectObservedPaths(params.input);
  if (observed.size > 0 && !discoveryThin) {
    const grounded = groundChangeStepsToObserved({
      plan,
      observed,
    });
    plan = grounded.plan;
    warnings.push(...grounded.warnings);
    reasonCodes.push(...grounded.reasonCodes);
    if (!grounded.ok) {
      return { plan, warnings, reasonCodes, ok: false };
    }
  }

  const writes = enforceChangeWriteLists(plan);
  plan = writes.plan;
  warnings.push(...writes.warnings);
  reasonCodes.push(...writes.reasonCodes);
  if (!writes.ok) {
    return { plan, warnings, reasonCodes, ok: false };
  }

  const decision = enforceDecisionComplete({
    plan,
    input: params.input,
  });
  warnings.push(...decision.warnings);
  reasonCodes.push(...decision.reasonCodes);
  if (!decision.ok) {
    return { plan, warnings, reasonCodes, ok: false };
  }

  return {
    plan,
    warnings,
    reasonCodes: uniqueCodes(reasonCodes),
    ok: true,
  };
}

function requiresEnterpriseBars(input: PlanningParsedInput): boolean {
  if (input.mode === "plan") return true;
  if (input.planningDepth === "visible" || input.planningDepth === "internal") {
    return true;
  }
  return (
    input.evidence.taskSize === "medium" ||
    input.evidence.taskSize === "large"
  );
}

function detectMetaPlan(
  plan: PlanArtifact,
  query: string,
): { hit: boolean } {
  const objective = plan.objective.trim();
  if (META_PLAN_ASK.test(objective) && !hasConcreteChangeWork(plan)) {
    return { hit: true };
  }
  // Ask was "produce a plan" and Change steps only restate that.
  if (META_PLAN_ASK.test(query) && !hasConcreteChangeWork(plan)) {
    return { hit: true };
  }
  const changeSteps = plan.phases
    .filter((phase) => changeLikePhaseName(phase.name))
    .flatMap((phase) => phase.steps);
  if (
    changeSteps.length > 0 &&
    changeSteps.every((step) => META_PLAN_STEP.test(`${step.intent} ${step.actionSummary}`))
  ) {
    return { hit: true };
  }
  return { hit: false };
}

function hasConcreteChangeWork(plan: PlanArtifact): boolean {
  return plan.phases
    .filter((phase) => changeLikePhaseName(phase.name))
    .flatMap((phase) => phase.steps)
    .some(
      (step) =>
        step.targetRefs.some(isConcretePlanTargetRef) &&
        !META_PLAN_STEP.test(`${step.intent} ${step.actionSummary}`),
    );
}

/**
 * Observed paths for grounding. Folder targets stay exact (children under the
 * folder OK). File paths also admit their immediate parent so siblings of a
 * read file are allowed — never the parent of a folder (that would admit
 * inventing `packages/never-seen` after only seeing `packages/cases`).
 */
function collectObservedPaths(input: PlanningParsedInput): Set<string> {
  const out = new Set<string>();
  const addExact = (raw: string) => {
    const normalized = normalizePath(raw);
    if (normalized) out.add(normalized);
  };
  const addFileAllowingSiblings = (raw: string) => {
    const normalized = normalizePath(raw);
    if (!normalized) return;
    out.add(normalized);
    const parent = immediateParent(normalized);
    if (parent) out.add(parent);
  };

  const brief = input.discoveryBrief;
  if (brief) {
    for (const file of brief.filesRead) {
      addFileAllowingSiblings(file.path);
    }
    for (const surface of brief.proposedChangeSurfaces) {
      addFileAllowingSiblings(surface.path);
    }
    for (const target of brief.targets) {
      if (target.kind === "folder") addExact(target.value);
      else addFileAllowingSiblings(target.value);
    }
  }
  for (const target of input.evidence.targets) {
    if (target.kind === "folder") addExact(target.value);
    else addFileAllowingSiblings(target.value);
  }
  for (const hint of input.knownPathHints ?? []) {
    if (looksLikeFilePath(hint)) addFileAllowingSiblings(hint);
    else addExact(hint);
  }
  for (const entry of input.scopedRepoMap?.entries ?? []) {
    if (looksLikeFilePath(entry.path)) addFileAllowingSiblings(entry.path);
    else addExact(entry.path);
  }
  for (const ref of input.contextReviewed ?? []) {
    if (looksLikeFilePath(ref.ref)) addFileAllowingSiblings(ref.ref);
    else addExact(ref.ref);
  }
  return out;
}

const EVIDENCE_JUNK =
  /discovery_tool_read|discovery_root_peek|discovery_root_glob|situation_pack_surroundings|discovery_model_search/i;

/** C4 — never ship dig evidence peeks as Build Change steps. */
function stripDiscoveryJunkSteps(plan: PlanArtifact): {
  plan: PlanArtifact;
  warnings: string[];
  reasonCodes: PlanningReasonCode[];
} {
  const warnings: string[] = [];
  const reasonCodes: PlanningReasonCode[] = [];
  let stripped = 0;
  const phases: PlanPhase[] = plan.phases.map((phase) => {
    if (!changeLikePhaseName(phase.name)) return phase;
    const steps = phase.steps.filter((step) => {
      const blob = `${step.actionSummary} ${step.intent} ${step.expectedOutcome}`;
      if (EVIDENCE_JUNK.test(blob)) {
        stripped += 1;
        return false;
      }
      return true;
    });
    return steps.length === phase.steps.length ? phase : { ...phase, steps };
  });
  if (stripped > 0) {
    reasonCodes.push("plan_junk_steps_stripped");
    warnings.push(
      `Removed ${stripped} discovery-evidence Change step(s) (not Build work).`,
    );
  }
  return {
    plan: stripped > 0 ? { ...plan, phases } : plan,
    warnings,
    reasonCodes,
  };
}

function groundChangeStepsToObserved(params: {
  plan: PlanArtifact;
  observed: Set<string>;
}): {
  plan: PlanArtifact;
  warnings: string[];
  reasonCodes: PlanningReasonCode[];
  ok: boolean;
} {
  const warnings: string[] = [];
  const reasonCodes: PlanningReasonCode[] = [];
  let dropped = 0;
  const phases: PlanPhase[] = params.plan.phases.map((phase) => {
    if (!changeLikePhaseName(phase.name)) {
      return phase;
    }
    const steps: PlanStep[] = phase.steps.map((step) => {
      const kept = step.targetRefs.filter((ref) =>
        isObservedRef(ref, params.observed),
      );
      if (kept.length < step.targetRefs.length) {
        dropped += step.targetRefs.length - kept.length;
      }
      return kept.length === step.targetRefs.length
        ? step
        : { ...step, targetRefs: kept };
    });
    return { ...phase, steps };
  });

  if (dropped > 0) {
    reasonCodes.push("plan_observed_refs_stripped");
    warnings.push(
      `Dropped ${dropped} Change targetRef(s) that were never observed in discovery / contextReviewed.`,
    );
  }

  const concreteLeft = phases
    .filter((phase) => changeLikePhaseName(phase.name))
    .flatMap((phase) => phase.steps)
    .filter((step) => step.targetRefs.some(isConcretePlanTargetRef));

  if (concreteLeft.length === 0) {
    reasonCodes.push("plan_observed_refs_empty");
    warnings.push(
      "No Change steps remain with observed targetRefs — inventing files is not allowed.",
    );
    return {
      plan: { ...params.plan, phases },
      warnings,
      reasonCodes,
      ok: false,
    };
  }

  reasonCodes.push("plan_observed_refs_ok");
  return {
    plan: { ...params.plan, phases },
    warnings,
    reasonCodes,
    ok: true,
  };
}

function enforceDecisionComplete(params: {
  plan: PlanArtifact;
  input: PlanningParsedInput;
}): {
  warnings: string[];
  reasonCodes: PlanningReasonCode[];
  ok: boolean;
} {
  const warnings: string[] = [];
  const reasonCodes: PlanningReasonCode[] = [];
  const band = params.input.evidence.taskSize;
  const bigPlus =
    band === "large" ||
    (params.input.mode === "plan" && band === "medium");
  if (!bigPlus && params.input.mode !== "plan") {
    return { warnings, reasonCodes, ok: true };
  }

  const changeBlob = params.plan.phases
    .filter((phase) => changeLikePhaseName(phase.name))
    .flatMap((phase) => phase.steps)
    .map((step) => `${step.intent} ${step.actionSummary}`)
    .join("\n");
  if (TBD_APPROACH.test(changeBlob) || TBD_APPROACH.test(params.plan.objective)) {
    reasonCodes.push("plan_decision_incomplete_tbd");
    warnings.push(
      "Decision-complete bar: approach must be named — TBD / figure-out-later is not enough for big+ plans.",
    );
    return { warnings, reasonCodes, ok: false };
  }

  if (params.plan.assumptions.length === 0 && params.plan.openQuestions.length === 0) {
    // Soft for normal plan mode; hard for large.
    if (band === "large") {
      reasonCodes.push("plan_decision_incomplete_assumptions");
      warnings.push(
        "Decision-complete bar: large plans need explicit assumptions (or openQuestions).",
      );
      return { warnings, reasonCodes, ok: false };
    }
  }

  const verify = [
    ...params.plan.verification.checks,
    ...params.plan.verification.commands,
    ...params.plan.verification.manualQa,
  ];
  const hasVerifyPhase = params.plan.phases.some((phase) =>
    /verify|test|check/i.test(phase.name),
  );
  if (verify.length === 0 && !hasVerifyPhase) {
    reasonCodes.push("plan_decision_incomplete_verify");
    warnings.push(
      "Decision-complete bar: verification checks or a Verify phase are required.",
    );
    return { warnings, reasonCodes, ok: false };
  }

  if (band === "large" && params.plan.risks.length === 0) {
    reasonCodes.push("plan_decision_incomplete_risks");
    warnings.push("Decision-complete bar: large plans must list risks.");
    return { warnings, reasonCodes, ok: false };
  }

  reasonCodes.push("plan_decision_complete");
  return { warnings, reasonCodes, ok: true };
}

function isObservedRef(ref: string, observed: Set<string>): boolean {
  const normalized = normalizePath(ref);
  if (!normalized) return false;
  if (observed.has(normalized)) return true;
  for (const path of observed) {
    // Child of an observed directory/file-parent is allowed; ancestor of an
    // observed path is not enough to invent a new sibling tree.
    if (normalized.startsWith(`${path}/`)) {
      return true;
    }
  }
  return false;
}

const ACTION_FILE_PATH =
  /(?:^|[\s"'`(])((?:[\w.-]+\/)+[\w.-]+\.\w{1,16}|[\w.-]+\.\w{1,16})(?=$|[\s"'`),.:;])/g;

/** Change steps that name a created/edited file must declare that path in write. */
function enforceChangeWriteLists(plan: PlanArtifact): {
  plan: PlanArtifact;
  warnings: string[];
  reasonCodes: PlanningReasonCode[];
  ok: boolean;
} {
  for (const phase of plan.phases) {
    if (!changeLikePhaseName(phase.name)) continue;
    for (const step of phase.steps) {
      if (step.write === undefined || step.write.length > 0) continue;
      const named = [...step.actionSummary.matchAll(ACTION_FILE_PATH)].map(
        (match) => match[1] ?? "",
      );
      if (named.some((path) => looksLikeFilePath(path))) {
        return {
          plan,
          warnings: [
            `Change step "${step.intent}" names a file to create or edit but leaves write empty.`,
          ],
          reasonCodes: ["plan_enterprise_empty_write"],
          ok: false,
        };
      }
    }
  }
  return { plan, warnings: [], reasonCodes: [], ok: true };
}

function immediateParent(path: string): string | undefined {
  const parts = path.split("/").filter((part) => part.length > 0);
  if (parts.length <= 1) return undefined;
  return parts.slice(0, -1).join("/");
}

/** Heuristic: last segment has a non-leading dot → treat as file. */
function looksLikeFilePath(path: string): boolean {
  const base = path.split("/").filter(Boolean).pop() ?? "";
  const dot = base.lastIndexOf(".");
  return dot > 0 && dot < base.length - 1;
}

function normalizePath(value: string): string {
  return normalizeRepoPathText(value, { stripAtPrefix: true });
}

function uniqueCodes(codes: readonly PlanningReasonCode[]): PlanningReasonCode[] {
  return [...new Set(codes)];
}
