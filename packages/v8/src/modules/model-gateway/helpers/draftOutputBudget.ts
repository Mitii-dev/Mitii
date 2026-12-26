import type { ModelRequest } from "../contracts";

/** Soft-default allowance for a plan draft: Plan-mode JSON 16k + thinking 4,096. */
export const PLAN_DRAFT_OUTPUT_ALLOWANCE = 20_096;

export function thinkingCapTokens(request: ModelRequest): number {
  if (request.reasoning?.enabled !== true) return 0;
  const cap = request.reasoning.maximumTokens;
  return typeof cap === "number" && cap > 0 ? cap : 0;
}

/** Plan JSON plus reserved thinking when the provider shares one output bucket. */
export function requestedOutputTokens(request: ModelRequest): number {
  return (request.maximumOutputTokens ?? 0) + thinkingCapTokens(request);
}

export function anthropicThinkingBudget(params: {
  request: ModelRequest;
  maxTokens: number;
  effortBudget: number;
}): number {
  const explicit = thinkingCapTokens(params.request);
  const budget = explicit > 0 ? explicit : params.effortBudget;
  return Math.min(budget, Math.max(1, params.maxTokens - 1));
}
