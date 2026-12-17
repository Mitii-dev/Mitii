import { isApprovedPlanFresh } from "./IsApprovedPlanFresh";

export interface PlanFreshnessSketch {
  /** Absent when the fingerprints cannot be compared. */
  fresh?: boolean;
  storePlanFingerprint?: string;
  reasonCodes: string[];
}

/** Compare host-approved plan fingerprint to Store/checkpoint fingerprint. */
export function checkPlanFreshness(params: {
  approvedPlanFingerprint?: string;
  storePlanFingerprint?: string;
}): PlanFreshnessSketch {
  const storePlanFingerprint = params.storePlanFingerprint;
  if (!params.approvedPlanFingerprint && !storePlanFingerprint) {
    return { reasonCodes: ["plan_freshness_not_applicable"] };
  }
  if (!params.approvedPlanFingerprint || !storePlanFingerprint) {
    // One side is missing: freshness cannot be judged, so never report stale.
    return {
      storePlanFingerprint,
      reasonCodes: ["plan_freshness_unknown"],
    };
  }
  const fresh = isApprovedPlanFresh({
    approvedPlanFingerprint: params.approvedPlanFingerprint,
    storePlanFingerprint,
  });
  return {
    fresh,
    storePlanFingerprint,
    reasonCodes: [fresh ? "plan_fresh" : "plan_stale"],
  };
}

export function buildPlanFingerprint(input: {
  runId: string;
  plateId?: string;
}): string {
  return `plan:${input.runId}:${input.plateId ?? "none"}`;
}
