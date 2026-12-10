import { compactPlan } from "../../helpers/CompactPlan";
import type { PlanFlowState } from "../types";

/**
 * Soft window budgets may shrink plans injected into execute prompts.
 * Plan mode's durable `.mitii/plans` MD must stay full-fidelity — never
 * truncate step prose because planning.budgetTokens was ~1–2k.
 */
export function compactPlanStep(
  state: PlanFlowState,
): Pick<PlanFlowState, "drafted" | "draftReasonCodes" | "status" | "usedTokens"> {
  const budgetTokens =
    state.parsed.mode === "plan"
      ? Number.MAX_SAFE_INTEGER
      : state.parsed.budgetTokens;
  const compacted = compactPlan({
    plan: state.drafted,
    budgetTokens,
  });
  return {
    drafted: compacted.plan,
    draftReasonCodes: [...state.draftReasonCodes, ...compacted.reasonCodes],
    status: compacted.compacted ? "compacted" : "validated",
    usedTokens: compacted.usedTokens,
  };
}
