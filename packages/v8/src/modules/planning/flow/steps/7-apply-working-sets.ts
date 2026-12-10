import { applyPlanWorkingSets } from "../../helpers/ApplyPlanWorkingSets";
import { fillStepMustRead } from "../../helpers/fillStepMustRead";
import type { PlanFlowState } from "../types";

export function applyWorkingSetsStep(
  state: PlanFlowState,
): Pick<PlanFlowState, "drafted" | "draftReasonCodes"> {
  const annotated = applyPlanWorkingSets({
    plan: state.drafted,
    input: state.parsed,
    strategy: state.strategyDecision,
  });
  return {
    drafted: fillStepMustRead(
      annotated.plan,
      state.parsed.discoveryBrief?.filesRead ?? [],
    ),
    draftReasonCodes: [...state.draftReasonCodes, ...annotated.reasonCodes],
  };
}
