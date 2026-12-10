/**
 * Store-facing living revise apply (W9). Keeps turn-loop wiring thin.
 */

import type { PlanArtifact } from "../../../modules/planning";
import {
  boundedLivingPlanRevise,
  type BoundedLivingPlanReviseResult,
} from "./BoundedLivingPlanRevise";
import { extractChangedPathsFromToolArgs } from "../task/ExtractChangedPathsFromToolArgs";

export type LivingPlanStorePort = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

/**
 * On path_out_of_scope during execute, optionally soft-revise the plan twin once.
 */
export function applyLivingPlanReviseOnPathDeny(input: {
  store: LivingPlanStorePort;
  args: unknown;
  runId?: string;
  route?: string;
}): BoundedLivingPlanReviseResult | undefined {
  if (input.route !== "execute") return undefined;

  const enabled = input.store.getSlice<boolean>("livingPlanReviseEnabled") === true;
  const plan = input.store.getSlice<PlanArtifact>("planArtifact");
  if (!plan) return undefined;

  const paths = extractChangedPathsFromToolArgs(input.args);
  const path = paths[0];
  if (!path) return undefined;

  const reviseCount =
    typeof input.store.getSlice<number>("livingPlanReviseCount") === "number"
      ? (input.store.getSlice<number>("livingPlanReviseCount") as number)
      : 0;

  const campaign = input.store.getSlice<{ activePhaseId?: string }>("campaignState");
  const result = boundedLivingPlanRevise({
    enabled,
    plan,
    reviseCount,
    signal: { kind: "path_out_of_scope", path },
    activePhaseId: campaign?.activePhaseId,
    runId: input.runId,
    plateId: plan.phases[0]?.id,
  });

  if (result.action === "bounded_revise_applied") {
    input.store.setSlice("planArtifact", result.plan);
    input.store.setSlice("livingPlanReviseCount", result.reviseCount);
    if (result.planFingerprint) {
      input.store.setSlice("planFingerprint", result.planFingerprint);
    }
    if (result.contentFingerprint) {
      input.store.setSlice("planContentFingerprint", result.contentFingerprint);
    }
  } else if (result.action === "hard_drift_suspend") {
    input.store.setSlice("livingPlanHardDrift", {
      path,
      reasonCodes: result.reasonCodes,
    });
  }

  return result;
}
