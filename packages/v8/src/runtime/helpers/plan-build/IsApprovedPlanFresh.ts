/**
 * Host Build from plan mode — approved plan must still match Store fingerprint.
 */
export function isApprovedPlanFresh(params: {
  approvedPlanFingerprint?: string;
  storePlanFingerprint?: string;
}): boolean {
  if (!params.approvedPlanFingerprint || !params.storePlanFingerprint) {
    return false;
  }
  return params.approvedPlanFingerprint === params.storePlanFingerprint;
}
