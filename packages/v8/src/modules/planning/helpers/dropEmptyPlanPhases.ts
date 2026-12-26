import type { PlanArtifact } from "../contracts";

/**
 * A phase with no steps cannot pass the plan schema. Drop those shells and
 * rewire dependencies so a later sanitizer cannot crash finalize.
 */
export function dropEmptyPlanPhases(plan: PlanArtifact): PlanArtifact {
  const phases = plan.phases.filter((phase) => phase.steps.length > 0);
  if (phases.length === plan.phases.length) {
    return plan;
  }
  const kept = new Set(phases.map((phase) => phase.id));
  return {
    ...plan,
    phases: phases.map((phase) => ({
      ...phase,
      dependencies: phase.dependencies.filter((id) => kept.has(id)),
    })),
  };
}
