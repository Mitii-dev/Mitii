/**
 * W4 / D21 — optional Build (clear context): drop dig transcript so execute
 * seeds from plan / getPhase only.
 */

import type { PlanArtifact } from "../../../modules/planning";

const DIG_SLICE_KEYS = [
  "discoveryBrief",
  "discoveryObservation",
  "discoveryPass",
  "situationPack",
  "toolJournal",
  "toolSummaries",
  "conversation",
  "modelMessages",
  "turnLoop",
] as const;

export type ClearContextOnBuildResult = {
  slices: Record<string, unknown>;
  reasonCodes: string[];
};

/**
 * Keep plan twin + campaign + desk; strip dig / transcript noise from hydrate.
 */
export function applyClearContextOnBuild(params: {
  slices: Record<string, unknown> | undefined;
}): ClearContextOnBuildResult {
  const base = { ...(params.slices ?? {}) };
  const reasonCodes = ["plan_build_clear_context"];
  for (const key of DIG_SLICE_KEYS) {
    if (key in base) {
      delete base[key];
    }
  }
  // Preserve plan / campaign / desk — required for getPhase execute.
  const plan = base.planArtifact as PlanArtifact | undefined;
  if (!plan) {
    reasonCodes.push("plan_build_clear_context_missing_plan");
  }
  return { slices: base, reasonCodes };
}
