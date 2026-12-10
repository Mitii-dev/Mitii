/**
 * Content fingerprint for plan twin structure (W9 / D19).
 * Used to detect hard drift vs bounded living revise.
 */

import { createHash } from "node:crypto";

import type { PlanArtifact } from "../../../modules/planning";

/** Stable structural digest of a PlanArtifact (objective + phases/steps/targets). */
export function buildPlanContentFingerprint(plan: PlanArtifact): string {
  const phases = plan.phases.map((phase) => ({
    id: phase.id,
    name: phase.name,
    steps: phase.steps.map((step) => ({
      id: step.id,
      intent: step.intent,
      targetRefs: [...(step.targetRefs ?? [])].sort(),
      actionSummary: step.actionSummary,
    })),
  }));
  const payload = JSON.stringify({
    objective: plan.objective,
    openQuestions: plan.openQuestions ?? [],
    phases,
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

/** Carry + content compound fingerprint for Build freshness / living revise bumps. */
export function buildPlanFingerprintWithContent(input: {
  runId: string;
  plateId?: string;
  contentFingerprint: string;
}): string {
  return `plan:${input.runId}:${input.plateId ?? "none"}:${input.contentFingerprint}`;
}
