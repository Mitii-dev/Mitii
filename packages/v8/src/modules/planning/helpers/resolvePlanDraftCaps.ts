export const INTERNAL_PLAN_DRAFT_THINKING_TOKENS = 1_024;
export const INTERNAL_PLAN_DRAFT_JSON_TOKENS = 12_000;
export const VISIBLE_PLAN_DRAFT_THINKING_TOKENS = 4_096;
export const VISIBLE_PLAN_DRAFT_JSON_TOKENS = 16_000;

export interface PlanDraftCaps {
  thinkingCapTokens: number;
  planCapTokens: number;
  reasoningEffort: "low" | "medium";
}

/** Thinking and plan-JSON caps stay separate so reasoning cannot consume the draft. */
export function resolvePlanDraftCaps(input: {
  mode?: string;
  route?: string;
  planningDepth?: string;
}): PlanDraftCaps {
  const visible =
    input.mode === "plan" ||
    input.route === "plan" ||
    input.planningDepth === "visible";
  if (visible) {
    return {
      thinkingCapTokens: VISIBLE_PLAN_DRAFT_THINKING_TOKENS,
      planCapTokens: VISIBLE_PLAN_DRAFT_JSON_TOKENS,
      reasoningEffort: "medium",
    };
  }
  return {
    thinkingCapTokens: INTERNAL_PLAN_DRAFT_THINKING_TOKENS,
    planCapTokens: INTERNAL_PLAN_DRAFT_JSON_TOKENS,
    reasoningEffort: "low",
  };
}
