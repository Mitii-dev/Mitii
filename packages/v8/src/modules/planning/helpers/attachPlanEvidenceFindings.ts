import type { DiscoveryBrief, PlanArtifact } from "../contracts";
import { preferEvidenceFindings } from "./preferEvidenceFindings";
import { dropIdentityAndSampleDumps } from "./userFacingFindings";

/**
 * Keep observed evidence on the plan so execution can read it without rediscovery.
 */
export function attachPlanEvidenceFindings(
  plan: PlanArtifact,
  brief: DiscoveryBrief | undefined,
): PlanArtifact {
  const evidence = dropIdentityAndSampleDumps(
    (brief?.observedFacts ?? [])
      .map((fact) => fact.trim().slice(0, 500))
      .filter(Boolean),
  );
  const findings = preferEvidenceFindings(
    evidence,
    dropIdentityAndSampleDumps(plan.findings ?? []),
  ).slice(0, 16);
  if (findings.length === 0) return plan;
  return { ...plan, findings };
}
