import type { DiscoveryBrief, PlanArtifact, PlanClarifyDraft } from "../../../modules/planning";
import type { ClarificationPayload } from "./ClarificationTypes";
import {
  buildEvidenceGapClarificationPayload,
  buildHollowPlanClarificationPayload,
  buildScopeForkClarificationPayload,
  collectHollowPlanObservedFiles,
} from "./BuildOriginClarificationPayload";
import type { EvidenceGapReadiness } from "../gates/predicates/ShouldSuspendForEvidenceGap";

export function buildAfterPlanClarificationPayload(params: {
  origin?: string;
  clarifyDraft?: PlanClarifyDraft;
  discoveryReadiness?: EvidenceGapReadiness;
  hollowFindings?: readonly string[];
  ask?: string;
  planArtifact?: PlanArtifact;
  discoveryBrief?: DiscoveryBrief;
}): ClarificationPayload | undefined {
  switch (params.origin) {
    case "scope_fork":
      return buildScopeForkClarificationPayload(params.clarifyDraft);
    case "hollow_plan":
      return buildHollowPlanClarificationPayload({
        findings: params.hollowFindings ?? params.clarifyDraft?.findings,
        ask: params.ask ?? params.planArtifact?.objective,
        observedFiles: collectHollowPlanObservedFiles({
          filesRead: params.discoveryBrief?.filesRead,
          surfaces: params.discoveryBrief?.proposedChangeSurfaces,
          contextReviewed: params.planArtifact?.contextReviewed,
        }),
      });
    case "evidence_gap":
      return buildEvidenceGapClarificationPayload(params.discoveryReadiness);
    default:
      return undefined;
  }
}
