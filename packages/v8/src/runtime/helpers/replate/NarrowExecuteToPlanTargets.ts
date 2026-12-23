/**
 * Narrow a live execute decision to plan write targets without a host pause.
 * Internal plans use this the same way Build uses replate scopes.
 */

import { compileGrantFromPlate, type GrantProfile } from "../../../modules/decision-policy";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import {
  extractPlanWriteTargets,
  intersectScopesWithPlanTargets,
  type PlanWriteTargetSource,
} from "./ExtractPlanWriteTargets";

export function narrowExecuteToPlanTargets(input: {
  decision: RuntimeDecisionSketch;
  plan?: PlanWriteTargetSource;
}): { decision: RuntimeDecisionSketch; reasonCodes: string[] } {
  const planWriteTargets = extractPlanWriteTargets(input.plan);
  if (planWriteTargets.length === 0) {
    return {
      decision: input.decision,
      reasonCodes: ["internal_scopes_no_plan_targets"],
    };
  }
  const priorFence = input.decision.mutationPathScopes ?? [];
  const mutationPathScopes = intersectScopesWithPlanTargets(
    priorFence,
    planWriteTargets,
  );
  const compiled = compileGrantFromPlate({
    grantProfile: input.decision.grantProfile as GrantProfile,
    pathScopes:
      input.decision.pathScopes.length > 0 ? input.decision.pathScopes : ["."],
    mutationPathScopes,
  });
  return {
    decision: {
      ...input.decision,
      ...(mutationPathScopes.length > 0 ? { mutationPathScopes } : {}),
      toolGrant: compiled.toolGrant,
      reasonCodes: [
        ...input.decision.reasonCodes,
        ...compiled.reasonCodes,
        "internal_scopes_subseteq_plan",
      ],
    },
    reasonCodes: ["internal_scopes_subseteq_plan"],
  };
}
