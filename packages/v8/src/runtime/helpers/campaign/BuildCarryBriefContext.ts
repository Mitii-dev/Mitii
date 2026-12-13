import type { PlanArtifact } from "../../../modules/planning";
import type { CampaignState } from "./CampaignState";
import type { CarryTaskBriefContext } from "./CarryTaskBrief";
import { resolvePlanBriefPath } from "../plan/ResolvePlanBriefPath";

/** Packet fields the active brief carries from the current campaign and plan. */
export function buildCarryBriefContext(input: {
  campaign?: CampaignState | null;
  plan?: PlanArtifact | null;
  savedPlanPath?: string;
  evidence?: {
    readPaths?: readonly string[];
    writtenPaths?: readonly string[];
    lastVerify?: string;
  };
}): CarryTaskBriefContext {
  const plan = input.plan ?? undefined;
  const campaign = input.campaign ?? undefined;
  const phaseId = campaign?.activePhaseId;
  const phaseIndex = plan && phaseId
    ? plan.phases.findIndex((phase) => phase.id === phaseId) + 1
    : 0;
  const phase = plan && phaseIndex > 0 ? plan.phases[phaseIndex - 1] : undefined;
  return {
    ...(campaign?.objective || plan?.objective
      ? { objective: campaign?.objective ?? plan?.objective }
      : {}),
    ...(campaign?.activePhaseName || phase?.name
      ? { phaseName: campaign?.activePhaseName ?? phase?.name }
      : {}),
    ...(phaseIndex > 0 ? { phaseIndex } : {}),
    ...(plan?.phases.length ? { phaseCount: plan.phases.length } : {}),
    ...(phase?.purpose ? { phasePurpose: phase.purpose } : {}),
    ...(plan ? { planPath: resolvePlanBriefPath(input.savedPlanPath) } : {}),
    ...(plan?.rules && plan.rules.length > 0 ? { rules: plan.rules } : {}),
    ...(plan?.constraints && plan.constraints.length > 0
      ? { constraints: plan.constraints }
      : {}),
    ...(plan?.outOfScope && plan.outOfScope.length > 0
      ? { outOfScope: plan.outOfScope }
      : {}),
    ...(input.evidence?.readPaths ? { readPaths: input.evidence.readPaths } : {}),
    ...(input.evidence?.writtenPaths
      ? { writtenPaths: input.evidence.writtenPaths }
      : {}),
    ...(input.evidence?.lastVerify
      ? { lastVerify: input.evidence.lastVerify }
      : {}),
  };
}
