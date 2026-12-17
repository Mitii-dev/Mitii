/**
 * Mint carry + content plan fingerprints when suspending for host Build (W9).
 */

import type { PlanArtifact } from "../../../modules/planning";
import { buildPlanFingerprint } from "../plan-build/CheckPlanFreshness";
import {
  buildPlanContentFingerprint,
  buildPlanFingerprintWithContent,
} from "../plan/BuildPlanContentFingerprint";

export function mintPlanFingerprintOnSuspend(input: {
  runId: string;
  plateId?: string;
  planArtifact?: Record<string, unknown> | null;
  setSlice: (key: string, value: unknown) => void;
}): string {
  let planFingerprint = buildPlanFingerprint({
    runId: input.runId,
    plateId: input.plateId,
  });
  const planArtifact = input.planArtifact;
  if (
    planArtifact &&
    typeof (planArtifact as { objective?: unknown }).objective === "string"
  ) {
    try {
      const contentFingerprint = buildPlanContentFingerprint(
        planArtifact as unknown as PlanArtifact,
      );
      input.setSlice("planContentFingerprint", contentFingerprint);
      planFingerprint = buildPlanFingerprintWithContent({
        runId: input.runId,
        plateId: input.plateId,
        contentFingerprint,
      });
    } catch {
      // Keep carry-only fingerprint if twin shape is incomplete.
    }
  }
  input.setSlice("planFingerprint", planFingerprint);
  return planFingerprint;
}
