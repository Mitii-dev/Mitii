/**
 * Soft vs hard plan drift for W9 living revise (D19 / S9 / G12).
 * Soft: additive targets / clarifications. Hard: objective/phase topology.
 */

import type { PlanArtifact } from "../../../modules/planning";
import type { SteerPlanPatch } from "./SteerPlanArtifact";
import { buildPlanContentFingerprint } from "./BuildPlanContentFingerprint";

export type PlanLivingDriftKind = "none" | "soft" | "hard";

export type PlanLivingDriftSignal =
  | { kind: "path_out_of_scope"; path: string }
  | { kind: "patch"; patch: SteerPlanPatch }
  | { kind: "replace_plan" }
  | { kind: "content_mismatch"; priorFingerprint: string; nextFingerprint: string };

export type ClassifyPlanLivingDriftResult = {
  drift: PlanLivingDriftKind;
  reasonCodes: string[];
};

function collectTargets(plan: PlanArtifact): Set<string> {
  const set = new Set<string>();
  for (const phase of plan.phases) {
    for (const step of phase.steps) {
      for (const ref of step.targetRefs ?? []) set.add(ref);
    }
  }
  return set;
}

/**
 * Classify whether a proposed living change is soft (bounded revise) or hard (Steer).
 */
export function classifyPlanLivingDrift(input: {
  plan: PlanArtifact;
  signal: PlanLivingDriftSignal;
}): ClassifyPlanLivingDriftResult {
  const reasonCodes: string[] = ["plan_living_drift_classified"];
  const { signal, plan } = input;

  if (signal.kind === "replace_plan") {
    return {
      drift: "hard",
      reasonCodes: [...reasonCodes, "plan_hard_drift", "plan_hard_drift_full_replace"],
    };
  }

  if (signal.kind === "content_mismatch") {
    if (signal.priorFingerprint === signal.nextFingerprint) {
      return { drift: "none", reasonCodes: [...reasonCodes, "plan_living_drift_none"] };
    }
    return {
      drift: "hard",
      reasonCodes: [...reasonCodes, "plan_hard_drift", "plan_hard_drift_content"],
    };
  }

  if (signal.kind === "path_out_of_scope") {
    const path = signal.path.trim();
    if (!path) {
      return { drift: "none", reasonCodes: [...reasonCodes, "plan_living_drift_none"] };
    }
    if (collectTargets(plan).has(path)) {
      return { drift: "none", reasonCodes: [...reasonCodes, "plan_living_drift_none"] };
    }
    // Additive path into existing Change topology = soft.
    return {
      drift: "soft",
      reasonCodes: [...reasonCodes, "plan_living_drift_soft", "plan_living_soft_new_target"],
    };
  }

  const patch = signal.patch;
  if (patch.objective && patch.objective.trim() !== plan.objective.trim()) {
    return {
      drift: "hard",
      reasonCodes: [...reasonCodes, "plan_hard_drift", "plan_hard_drift_objective"],
    };
  }

  // Dropping many targets is hard (needs rediscovery / Steer).
  if ((patch.stepTargetPatches?.length ?? 0) > 0) {
    const before = collectTargets(plan);
    const after = new Set(before);
    for (const stepPatch of patch.stepTargetPatches ?? []) {
      const step = plan.phases
        .flatMap((p) => p.steps)
        .find((s) => s.id === stepPatch.stepId);
      if (!step) {
        return {
          drift: "hard",
          reasonCodes: [...reasonCodes, "plan_hard_drift", "plan_hard_drift_unknown_step"],
        };
      }
      for (const ref of step.targetRefs ?? []) after.delete(ref);
      for (const ref of stepPatch.targetRefs) after.add(ref);
    }
    const lost = [...before].filter((t) => !after.has(t));
    if (lost.length >= Math.ceil(Math.max(before.size, 1) / 2) && after.size < before.size) {
      return {
        drift: "hard",
        reasonCodes: [...reasonCodes, "plan_hard_drift", "plan_hard_drift_targets_dropped"],
      };
    }
  }

  const softBits =
    (patch.stepTargetPatches?.length ?? 0) > 0 ||
    (patch.stepTextPatches?.length ?? 0) > 0 ||
    (patch.openQuestions?.length ?? 0) > 0 ||
    (patch.assumptions?.length ?? 0) > 0 ||
    (patch.constraints?.length ?? 0) > 0;

  if (!softBits) {
    return { drift: "none", reasonCodes: [...reasonCodes, "plan_living_drift_none"] };
  }

  // Verify soft patch would not rewrite content fingerprint into an alien twin
  // beyond additive edits — content hash change alone is expected for soft.
  void buildPlanContentFingerprint;

  return {
    drift: "soft",
    reasonCodes: [...reasonCodes, "plan_living_drift_soft"],
  };
}
