/**
 * Build a soft SteerPlanPatch that adds an out-of-scope path to the active
 * Change step (W9 / G12). Prefer first Change-like phase; else first phase.
 */

import type { PlanArtifact } from "../../../modules/planning";
import type { SteerPlanPatch } from "./SteerPlanArtifact";

function isChangeLike(name: string): boolean {
  return /change|implement|mutate|edit|fix|build/i.test(name);
}

/**
 * Propose additive targetRefs patch for a discovered path outside the fence.
 * Returns undefined when path already covered or plan has no steps.
 */
export function proposeLivingPlanTargetPatch(input: {
  plan: PlanArtifact;
  path: string;
  /** Prefer this phase id when present. */
  activePhaseId?: string;
}): SteerPlanPatch | undefined {
  const path = input.path.trim();
  if (!path) return undefined;

  const phases = input.plan.phases;
  if (phases.length === 0) return undefined;

  const active =
    (input.activePhaseId
      ? phases.find((p) => p.id === input.activePhaseId)
      : undefined) ??
    phases.find((p) => isChangeLike(p.name)) ??
    phases[0];

  const step =
    active.steps.find((s) => (s.targetRefs?.length ?? 0) > 0) ?? active.steps[0];
  if (!step) return undefined;

  const existing = [...(step.targetRefs ?? [])];
  if (existing.includes(path)) return undefined;

  return {
    stepTargetPatches: [
      {
        stepId: step.id,
        targetRefs: [...existing, path].slice(0, 32),
      },
    ],
    openQuestions: [
      ...(input.plan.openQuestions ?? []),
      `Living revise: added target ${path} after material discovery during Build.`,
    ].slice(0, 12),
  };
}
