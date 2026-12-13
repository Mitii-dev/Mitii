import { applyPlanWorkingSets } from "../../helpers/ApplyPlanWorkingSets";
import { fillStepMustRead } from "../../helpers/fillStepMustRead";
import { narrowStepWriteTargets } from "../../helpers/narrowStepWriteTargets";
import type { PlanningWriteTargetPort } from "../../ports/PlanningWriteTargetPort";
import type { PlanFlowState } from "../types";

export async function applyWorkingSetsStep(params: {
  state: PlanFlowState;
  writeTargets?: PlanningWriteTargetPort;
}): Promise<Pick<PlanFlowState, "drafted" | "draftReasonCodes">> {
  const { state } = params;
  const annotated = applyPlanWorkingSets({
    plan: state.drafted,
    input: state.parsed,
    strategy: state.strategyDecision,
  });
  const narrowed = await narrowStepWriteTargets({
    plan: annotated.plan,
    ...(params.writeTargets ? { port: params.writeTargets } : {}),
  });
  return {
    drafted: fillStepMustRead(
      narrowed.plan,
      state.parsed.discoveryBrief?.filesRead ?? [],
    ),
    draftReasonCodes: [
      ...state.draftReasonCodes,
      ...annotated.reasonCodes,
    ],
  };
}
