import type {
  PlanArtifact,
  PlanStrategyDecision,
  PlanningReasonCode,
} from "../contracts";
import {
  DEFAULT_MAX_PLAN_PHASES,
  DEFAULT_MAX_STEPS_PER_PHASE,
  DEFAULT_PLAN_CHARACTERS_PER_TOKEN,
} from "../defaults";
import { PLANNING_WORKING_SET_POLICY } from "../rules";
import { serializePlanText } from "./SerializePlanText";
import { fitPlanPhasesToLimit } from "./fitPlanPhasesToLimit";

export {
  formatPlanAsAnswer,
  formatPlanSummaryAnswer,
  serializePlanForPrompt,
  serializePlanText,
  shortPlanTitle,
} from "./SerializePlanText";

export interface CompactPlanResult {
  plan: PlanArtifact;
  usedTokens: number;
  compacted: boolean;
  reasonCodes: PlanningReasonCode[];
}

/**
 * Compact a plan to fit a soft token budget while preserving structure.
 */
export function compactPlan(params: {
  plan: PlanArtifact;
  budgetTokens: number;
  charactersPerToken?: number;
}): CompactPlanResult {
  const charactersPerToken =
    params.charactersPerToken ?? DEFAULT_PLAN_CHARACTERS_PER_TOKEN;
  const reasonCodes: PlanningReasonCode[] = [];

  let plan = params.plan;
  let serialized = serializePlanText(plan);
  let usedTokens = estimateTokens(serialized, charactersPerToken);
  let compacted = false;

  if (usedTokens <= params.budgetTokens) {
    return { plan, usedTokens, compacted, reasonCodes };
  }

  plan = dropPlanProse(plan);
  compacted = true;
  serialized = serializePlanText(plan);
  usedTokens = estimateTokens(serialized, charactersPerToken);
  if (usedTokens <= params.budgetTokens) {
    reasonCodes.push("plan_compacted");
    return { plan, usedTokens, compacted, reasonCodes };
  }

  if (plan.phases.length > DEFAULT_MAX_PLAN_PHASES) {
    plan = {
      ...plan,
      phases: fitPlanPhasesToLimit(plan.phases, DEFAULT_MAX_PLAN_PHASES),
    };
  }

  plan = {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      steps: capCompactedPhaseSteps(phase.steps).map((step) => {
        const diagnostic = isDiagnosticBatchStep(step.id);
        return {
          ...step,
          actionSummary: truncate(step.actionSummary, diagnostic ? 80 : 240),
          expectedOutcome: truncate(step.expectedOutcome, diagnostic ? 80 : 160),
          intent: truncate(step.intent, 160),
        };
      }),
      purpose: truncate(phase.purpose, 200),
      successCriteria: phase.successCriteria.slice(0, 2),
    })),
  };

  serialized = serializePlanText(plan);
  usedTokens = estimateTokens(serialized, charactersPerToken);
  reasonCodes.push("plan_compacted");

  return { plan, usedTokens, compacted, reasonCodes };
}

function dropPlanProse(plan: PlanArtifact): PlanArtifact {
  return {
    ...plan,
    alternatives: [],
    rollback: undefined,
    assumptions: plan.assumptions.slice(0, 2).map((item) => truncate(item, 160)),
    openQuestions: plan.openQuestions.slice(0, 2).map((item) => truncate(item, 160)),
    risks: plan.risks.slice(0, 2).map((risk) => ({
      ...risk,
      summary: truncate(risk.summary, 160),
      mitigation: risk.mitigation ? truncate(risk.mitigation, 120) : undefined,
    })),
  };
}

/**
 * Recover a conservative strategy when a host-carried or resumed plan has
 * no persisted PlanStrategyDecision. Prefers follow_evidence only when
 * Discover is absent and Change steps look file-scoped.
 */
export function inferPlanStrategyFromArtifact(
  plan: PlanArtifact,
): PlanStrategyDecision {
  const phaseNames = plan.phases.map((phase) => phase.name.toLowerCase());
  const hasDiscover = phaseNames.some((name) =>
    /discover|inspect|explore|investigate/.test(name),
  );
  const changeSteps = plan.phases
    .filter((phase) => /change|implement|fix|build|apply/.test(phase.name.toLowerCase()))
    .flatMap((phase) => phase.steps);
  const hasConcreteChange = changeSteps.some((step) =>
    /\.\w{1,16}\b|:\d{1,6}\b/.test(
      `${step.intent} ${step.targetRefs.join(" ")}`,
    ),
  );
  const looksLikeDiagnosticRepair = changeSteps.some((step) =>
    /\bTS\d+\b|:\d{1,6}\b/.test(`${step.intent} ${step.actionSummary}`),
  );
  const reviewedFiles = plan.contextReviewed.some(
    (ref) => ref.kind === "file" && /\.\w{1,16}$/.test(ref.ref),
  );

  if (hasDiscover) {
    return {
      schemaVersion: 1,
      strategy: "discover_and_plan",
      rationale: "Inferred from a Discover phase on the carried plan.",
      skipDiscover: false,
      useBuildEvidence: false,
    };
  }
  if (looksLikeDiagnosticRepair) {
    return {
      schemaVersion: 1,
      strategy: "follow_evidence",
      rationale: "Inferred from Change steps that cite diagnostic locations.",
      skipDiscover: true,
      useBuildEvidence: true,
    };
  }
  if (hasConcreteChange && reviewedFiles) {
    return {
      schemaVersion: 1,
      strategy: "discover_and_plan",
      rationale:
        "Inferred from a Change-only plan whose reviewed files show discovery already ran.",
      skipDiscover: true,
      useBuildEvidence: false,
    };
  }
  if (hasConcreteChange) {
    return {
      schemaVersion: 1,
      strategy: "plan_from_ask",
      rationale: "Inferred from file-scoped Change steps without diagnostic evidence.",
      skipDiscover: true,
      useBuildEvidence: false,
    };
  }
  return {
    schemaVersion: 1,
    strategy: "plan_from_ask",
    rationale: "Inferred from a plan without discovery or concrete diagnostic steps.",
    skipDiscover: true,
    useBuildEvidence: false,
  };
}

function estimateTokens(text: string, charactersPerToken: number): number {
  return Math.max(1, Math.ceil(text.length / charactersPerToken));
}

function isDiagnosticBatchStep(id: string): boolean {
  return id.startsWith("step-fix-diagnostic-");
}

function capCompactedPhaseSteps<T extends { id: string }>(steps: readonly T[]): T[] {
  const diagnostic = steps.filter((step) => isDiagnosticBatchStep(step.id));
  const other = steps.filter((step) => !isDiagnosticBatchStep(step.id));
  const keptDiagnostic = diagnostic.slice(
    0,
    PLANNING_WORKING_SET_POLICY.maxBatchesOnPlan,
  );
  const remaining = Math.max(0, 20 - keptDiagnostic.length);
  return [
    ...keptDiagnostic,
    ...other.slice(0, Math.min(DEFAULT_MAX_STEPS_PER_PHASE, remaining)),
  ];
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}
