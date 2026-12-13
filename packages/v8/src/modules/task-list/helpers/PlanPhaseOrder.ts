import type { PlanArtifact } from "../../planning";

type PlanPhase = PlanArtifact["phases"][number];
type PlanStep = PlanPhase["steps"][number];

/** Discovery phases wait until executable work is done, unless they are the only work. */
export function isDiscoveryPhaseName(name: string): boolean {
  return /^(discover|explore|investigate|clarify)$/i.test(name.trim());
}

/** Trailing or named verification phases run in plan order, after earlier work. */
export function isVerificationPhaseName(name: string): boolean {
  return /^(verify|verification|tests?|qa|checks?)\b/i.test(name.trim());
}

/**
 * Map a verification step titled for a plan phase onto that phase.
 * "Phase 2 — Verify catalog" belongs to the second implementation phase.
 */
export function ownerPhaseIdForVerificationStep(
  plan: PlanArtifact,
  step: Pick<PlanStep, "intent">,
): string | undefined {
  const match = step.intent.match(/\bphase\s*(\d+)\b/i);
  if (!match?.[1]) return undefined;
  const index = Number(match[1]);
  if (!Number.isInteger(index) || index < 1) return undefined;

  const work = plan.phases.filter(
    (phase) =>
      !isDiscoveryPhaseName(phase.name) && !isVerificationPhaseName(phase.name),
  );
  const named = work.find((phase) =>
    new RegExp(`\\bphase\\s*${index}\\b`, "i").test(phase.name),
  );
  if (named) return named.id;

  const byPlanIndex = plan.phases[index - 1];
  if (
    byPlanIndex &&
    !isDiscoveryPhaseName(byPlanIndex.name) &&
    !isVerificationPhaseName(byPlanIndex.name)
  ) {
    return byPlanIndex.id;
  }
  return work[index - 1]?.id;
}

/** Verification steps that belong to one implementation phase. */
export function verificationStepsOwnedByPhase(
  plan: PlanArtifact,
  phaseId: string,
): Array<{ phase: PlanPhase; step: PlanStep; ownerPhaseId: string }> {
  const owned: Array<{ phase: PlanPhase; step: PlanStep; ownerPhaseId: string }> =
    [];
  for (const phase of plan.phases) {
    if (!isVerificationPhaseName(phase.name)) continue;
    for (const step of phase.steps) {
      if (ownerPhaseIdForVerificationStep(plan, step) !== phaseId) continue;
      owned.push({ phase, step, ownerPhaseId: phaseId });
    }
  }
  return owned;
}
