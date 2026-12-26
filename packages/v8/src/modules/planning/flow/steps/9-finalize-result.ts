import { PLANNING_SCHEMA_VERSION } from "../../constants";
import { planArtifactSchema, planningResultSchema } from "../../contracts";
import type { PlanningReasonCode, PlanningResult } from "../../contracts";
import { dropEmptyPlanPhases } from "../../helpers/dropEmptyPlanPhases";
import type { PlanFlowState } from "../types";

export function finalizeResultStep(params: {
  state: PlanFlowState;
  startedMs: number;
}): PlanningResult {
  const { state, startedMs } = params;
  const repaired = dropEmptyPlanPhases(state.drafted);
  const parsedPlan = planArtifactSchema.safeParse(repaired);
  const keepPlan =
    parsedPlan.success &&
    (parsedPlan.data.phases.some((phase) => phase.steps.length > 0) ||
      parsedPlan.data.objective.trim().length > 0);

  const blocked = Boolean(state.blocked) || !parsedPlan.success;
  const reasonCodes = unique([
    ...(blocked ? [] : (["plan_drafted"] as const)),
    ...state.strategyReasonCodes,
    ...state.draftReasonCodes,
    ...(parsedPlan.success ? [] : (["plan_blocked_invalid"] as const)),
  ]);

  const warnings = [...state.strategyWarnings, ...state.draftWarnings];
  if (!parsedPlan.success) {
    warnings.push("Plan failed schema validation.");
  }

  return planningResultSchema.parse({
    schemaVersion: PLANNING_SCHEMA_VERSION,
    status: blocked ? "blocked" : (state.status ?? "validated"),
    ...(keepPlan ? { plan: parsedPlan.data } : {}),
    warnings,
    reasonCodes:
      reasonCodes.length > 0 ? reasonCodes : (["plan_blocked_invalid"] as const),
    usedTokens: blocked ? 0 : (state.usedTokens ?? 0),
    budgetTokens: state.parsed.budgetTokens,
    durationMs: Date.now() - startedMs,
    strategy: state.strategyDecision,
    ...(state.clarifyDraft ? { clarifyDraft: state.clarifyDraft } : {}),
  });
}

function unique(codes: readonly PlanningReasonCode[]): PlanningReasonCode[] {
  return [...new Set(codes)];
}
