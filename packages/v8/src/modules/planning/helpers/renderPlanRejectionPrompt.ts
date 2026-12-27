import type { PlanningParsedInput } from "../contracts";
import {
  PLAN_REJECTION_CONCRETE_HINT,
  PLAN_REJECTION_HINTS,
} from "../rules/planRejectionHints";

/**
 * Tell the replan why the engine refused the previous draft, so a
 * deterministic model does not return the same plan. No-op without a rejection.
 */
export function renderPlanRejectionPrompt(base: string, input: PlanningParsedInput): string {
  const rejection = input.priorRejection;
  if (!rejection) return base;
  const codes = [rejection.reasonCode, ...rejection.qualityCodes];
  const hints = PLAN_REJECTION_HINTS.filter((entry) =>
    codes.some((code) => code.startsWith(entry.codePrefix)),
  ).map((entry) => entry.hint);
  return [
    base,
    "",
    '<plan_rejection trust="engine">',
    JSON.stringify(rejection),
    "The previous plan for this request was rejected by the engine's plan gate.",
    PLAN_REJECTION_CONCRETE_HINT,
    ...hints,
    "</plan_rejection>",
  ].join("\n");
}
