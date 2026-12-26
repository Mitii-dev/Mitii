import {
  askNeedsPlanScopeFork,
  type PlanArtifact,
  type PlanClarifyDraft,
  type PlanStrategyDecision,
} from "../../../modules/planning";

export function afterPlanClarifyFlags(params: {
  mode?: "ask" | "plan" | "agent";
  route?: string;
  planningDepth?: string;
  message: string;
  query?: string;
  clarifyDraft?: PlanClarifyDraft;
  planStrategy?: PlanStrategyDecision;
  planArtifact?: PlanArtifact;
}): {
  hasClarifyDraft: boolean;
  planStrategy?: string;
  askNeedsScopeFork: boolean;
  scopeChoiceResolved: boolean;
  qualityFloor: boolean;
} {
  const query = params.query ?? params.message;
  const requestedOutcomes = params.planArtifact?.openQuestions ?? [];
  return {
    hasClarifyDraft: Boolean(params.clarifyDraft),
    ...(params.planStrategy?.strategy
      ? { planStrategy: params.planStrategy.strategy }
      : {}),
    askNeedsScopeFork: askNeedsPlanScopeFork({
      query,
      requestedOutcomes,
    }),
    scopeChoiceResolved: /\nClarification:/i.test(params.message),
    qualityFloor:
      params.mode === "plan" ||
      params.route === "plan" ||
      (params.mode === "agent" && params.planningDepth === "visible"),
  };
}
