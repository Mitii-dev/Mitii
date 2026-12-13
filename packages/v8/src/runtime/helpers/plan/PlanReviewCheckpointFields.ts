/** Plan artifact attached when hard drift returns the run to plan review. */
export function planReviewCheckpointFields(
  kind: string | undefined,
  store: { getSlice<T>(key: string): T | undefined },
): { plan?: unknown } {
  if (kind !== "plan_approval_required") return {};
  const plan = store.getSlice("planArtifact");
  return plan ? { plan } : {};
}

/** Hard drift suspends for plan review instead of continuing the campaign. */
export function hardDriftReviewGate(
  store: { getSlice<T>(key: string): T | undefined },
  extra?: { toolId?: string; invocationId?: string },
):
  | {
      status: "suspended";
      kind: "plan_approval_required";
      toolId?: string;
      invocationId?: string;
      reasonCodes: string[];
    }
  | undefined {
  const drift = store.getSlice<{ reasonCodes?: string[] }>("livingPlanHardDrift");
  if (!drift) return undefined;
  return {
    status: "suspended",
    kind: "plan_approval_required",
    toolId: extra?.toolId,
    invocationId: extra?.invocationId,
    reasonCodes: [
      ...(drift.reasonCodes ?? ["plan_hard_drift"]),
      "gate_plan_hard_drift_review",
    ],
  };
}
