/**
 * W9 / D19 / S9 — one bounded plan twin revise during Build/execute.
 * Soft drift → steer patch + fingerprint bump. Hard drift → Steer required.
 * Never rewrites every turn (budget max 1).
 */

import type { PlanArtifact } from "../../../modules/planning";
import {
  buildPlanContentFingerprint,
  buildPlanFingerprintWithContent,
} from "./BuildPlanContentFingerprint";
import {
  classifyPlanLivingDrift,
  type PlanLivingDriftSignal,
} from "./ClassifyPlanLivingDrift";
import { proposeLivingPlanTargetPatch } from "./ProposeLivingPlanTargetPatch";
import {
  steerPlanArtifact,
  type SteerPlanPatch,
} from "./SteerPlanArtifact";

export const LIVING_PLAN_REVISE_MAX = 1 as const;

export type BoundedLivingPlanReviseAction =
  | "none"
  | "bounded_revise_applied"
  | "hard_drift_suspend";

export type BoundedLivingPlanReviseInput = {
  /** Opt-in — when false, skip. */
  enabled: boolean;
  plan: PlanArtifact;
  /** How many living revises already applied this execute campaign. */
  reviseCount?: number;
  signal: PlanLivingDriftSignal;
  /** Optional explicit patch (overrides path→patch derivation). */
  patch?: SteerPlanPatch;
  activePhaseId?: string;
  runId?: string;
  plateId?: string;
};

export type BoundedLivingPlanReviseResult = {
  action: BoundedLivingPlanReviseAction;
  plan: PlanArtifact;
  planFingerprint?: string;
  contentFingerprint?: string;
  reviseCount: number;
  reasonCodes: string[];
};

/**
 * Apply at most one soft living revise, or signal hard drift for Steer/re-approve.
 */
export function boundedLivingPlanRevise(
  input: BoundedLivingPlanReviseInput,
): BoundedLivingPlanReviseResult {
  const reviseCount = Math.max(0, input.reviseCount ?? 0);
  const reasonCodes: string[] = [];

  if (!input.enabled) {
    return {
      action: "none",
      plan: input.plan,
      reviseCount,
      reasonCodes: ["plan_living_revise_skipped_opt_out"],
    };
  }

  if (reviseCount >= LIVING_PLAN_REVISE_MAX) {
    const drift = classifyPlanLivingDrift({
      plan: input.plan,
      signal: input.signal,
    });
    if (drift.drift === "none") {
      return {
        action: "none",
        plan: input.plan,
        reviseCount,
        reasonCodes: [...reasonCodes, ...drift.reasonCodes, "plan_living_revise_budget_exhausted"],
      };
    }
    return {
      action: "hard_drift_suspend",
      plan: input.plan,
      reviseCount,
      reasonCodes: [
        ...reasonCodes,
        "plan_living_revise_budget_exhausted",
        "plan_hard_drift",
        "plan_hard_drift_steer_required",
        ...drift.reasonCodes,
      ],
    };
  }

  reasonCodes.push("plan_living_revise_eligible");

  let patch = input.patch;
  if (!patch && input.signal.kind === "path_out_of_scope") {
    patch = proposeLivingPlanTargetPatch({
      plan: input.plan,
      path: input.signal.path,
      activePhaseId: input.activePhaseId,
    });
    if (!patch) {
      return {
        action: "none",
        plan: input.plan,
        reviseCount,
        reasonCodes: [...reasonCodes, "plan_living_revise_no_patch"],
      };
    }
  }

  const signalForClassify: PlanLivingDriftSignal =
    patch && input.signal.kind !== "replace_plan"
      ? { kind: "patch", patch }
      : input.signal;

  const drift = classifyPlanLivingDrift({
    plan: input.plan,
    signal: signalForClassify,
  });
  reasonCodes.push(...drift.reasonCodes);

  if (drift.drift === "none") {
    return {
      action: "none",
      plan: input.plan,
      reviseCount,
      reasonCodes,
    };
  }

  if (drift.drift === "hard" || !patch) {
    return {
      action: "hard_drift_suspend",
      plan: input.plan,
      reviseCount,
      reasonCodes: [
        ...reasonCodes,
        "plan_hard_drift",
        "plan_hard_drift_steer_required",
      ],
    };
  }

  const steered = steerPlanArtifact({ plan: input.plan, patch });
  reasonCodes.push(...steered.reasonCodes);

  if (!steered.hollowCheck.ok || steered.needsRediscovery) {
    return {
      action: "hard_drift_suspend",
      plan: input.plan,
      reviseCount,
      reasonCodes: [
        ...reasonCodes,
        "plan_hard_drift",
        "plan_hard_drift_steer_required",
      ],
    };
  }

  const contentFingerprint = buildPlanContentFingerprint(steered.plan);
  const planFingerprint = input.runId
    ? buildPlanFingerprintWithContent({
        runId: input.runId,
        plateId: input.plateId ?? steered.plan.phases[0]?.id,
        contentFingerprint,
      })
    : undefined;

  return {
    action: "bounded_revise_applied",
    plan: steered.plan,
    planFingerprint,
    contentFingerprint,
    reviseCount: reviseCount + 1,
    reasonCodes: [
      ...reasonCodes,
      "plan_living_revise_applied",
      "plan_fingerprint_bumped_revise",
    ],
  };
}
