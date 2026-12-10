import type { PlanArtifact } from "../contracts";

/**
 * Give each change step the discovery files it should read before editing.
 */
export function fillStepMustRead(
  plan: PlanArtifact,
  filesRead: readonly { path: string }[],
): PlanArtifact {
  const observed = filesRead.map((file) => file.path);
  if (observed.length === 0) return plan;
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      steps: phase.steps.map((step) => {
        if ((step.mustRead?.length ?? 0) > 0) return step;
        const related = observed
          .filter((path) =>
            step.targetRefs.some((target) => sharesNeighborhood(path, target)),
          )
          .filter((path) => !step.targetRefs.includes(path))
          .slice(0, 8);
        const reads = related.length > 0 ? related : step.targetRefs.slice(0, 8);
        return reads.length > 0 ? { ...step, mustRead: reads } : step;
      }),
    })),
  };
}

function sharesNeighborhood(path: string, target: string): boolean {
  const left = path.replace(/\\/g, "/");
  const right = target.replace(/\\/g, "/");
  if (left === right) return true;
  const leftDir = left.split("/").slice(0, -1).join("/");
  const rightDir = right.split("/").slice(0, -1).join("/");
  return Boolean(leftDir && rightDir && (leftDir === rightDir || left.startsWith(`${rightDir}/`)));
}
