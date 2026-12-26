import type { PlanPhase, PlanStep } from "../contracts";
import { PLANNING_WORKING_SET_POLICY } from "../rules";

/**
 * Keep every Change step when a plan exceeds the phase cap.
 * Overflow phases merge into the last retained Change phase instead of
 * being dropped, so Verify still depends on the work it reads.
 */
export function fitPlanPhasesToLimit(
  phases: readonly PlanPhase[],
  maxPhases: number,
): PlanPhase[] {
  if (phases.length <= maxPhases) return [...phases];
  const last = phases[phases.length - 1];
  const verifyLast = Boolean(last && isVerifyPhase(last));
  const change = verifyLast ? phases.slice(0, -1) : [...phases];
  const verify = verifyLast && last ? [last] : [];
  const maxChange = Math.max(1, maxPhases - verify.length);
  if (change.length <= maxChange) {
    return reindexPhases([...change, ...verify]);
  }
  const kept = change.slice(0, Math.max(0, maxChange - 1));
  const overflow = change.slice(Math.max(0, maxChange - 1));
  const merged = mergeChangePhases(overflow);
  return reindexPhases([...kept, merged, ...verify]);
}

function mergeChangePhases(phases: readonly PlanPhase[]): PlanPhase {
  const first = phases[0]!;
  const steps = capSteps(phases.flatMap((phase) => phase.steps));
  const names = phases.map((phase) => phase.name.trim()).filter(Boolean);
  const name =
    names.length === 1
      ? names[0]!
      : `${names[0]} and remaining work`.slice(0, 120);
  const purpose = names.join("; ").slice(0, 500) || first.purpose;
  return {
    ...first,
    name,
    purpose,
    steps,
    successCriteria: unique(
      phases.flatMap((phase) => phase.successCriteria),
    ).slice(0, 12),
  };
}

function capSteps(steps: readonly PlanStep[]): PlanStep[] {
  return steps.slice(0, PLANNING_WORKING_SET_POLICY.maxBatchesOnPlan);
}

function reindexPhases(phases: readonly PlanPhase[]): PlanPhase[] {
  return phases.map((phase, index) => {
    const prev = index > 0 ? phases[index - 1] : undefined;
    return {
      ...phase,
      dependencies: prev ? [prev.id] : [],
    };
  });
}

function isVerifyPhase(phase: PlanPhase): boolean {
  return /verify|test|check/i.test(phase.name);
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.trim().length > 0))];
}
