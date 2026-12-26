import {
  detailPlanPhase,
  phaseNeedsDetail,
  type PlanArtifact,
} from "../../../modules/planning";
import type { StepContext } from "../../flow/steps/StepContext";
import { currentPackedPhaseId } from "../campaign/RefreshActivePhasePack";
import { rematerializePlanDesk } from "./RematerializePlanDesk";

/** Fill outline phase bodies when that phase becomes active. Truncation retries this phase only. */
export async function ensureActivePhaseDetail(ctx: StepContext): Promise<string[]> {
  const reasonCodes: string[] = [];
  const plan = ctx.store.getSlice<PlanArtifact>("planArtifact");
  const llm = ctx.deps?.planningLlm;
  if (plan && llm) {
    const phaseId = currentPackedPhaseId(ctx.store);
    const phase = plan.phases.find((item) => item.id === phaseId || item.name === phaseId);
    if (phaseNeedsDetail(phase)) {
      const detailed = await detailPlanPhase({ plan, phaseId, llm });
      ctx.store.setSlice("planArtifact", detailed);
      reasonCodes.push("plan_phase_detailed");
    }
  }
  const livePlan = ctx.store.getSlice<PlanArtifact>("planArtifact");
  if (livePlan) {
    reasonCodes.push(...rematerializePlanDesk({ store: ctx.store, plan: livePlan }));
  }
  return reasonCodes;
}
