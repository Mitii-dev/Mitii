import type { PlanArtifact } from "../contracts";
import type { PlanningWriteTargetPort } from "../ports/PlanningWriteTargetPort";

export interface NarrowStepWriteTargetsResult {
  plan: PlanArtifact;
  /** Count of paths moved out of write because the workspace marks them generated. */
  narrowedCount: number;
}

/**
 * Keep each Change step's `write` to paths an agent edits.
 * Generated / ignored outputs stay in `targetRefs` as scope only.
 */
export async function narrowStepWriteTargets(params: {
  plan: PlanArtifact;
  port?: PlanningWriteTargetPort;
}): Promise<NarrowStepWriteTargetsResult> {
  if (!params.port) {
    return { plan: params.plan, narrowedCount: 0 };
  }
  const cache = new Map<string, boolean>();
  const unique = new Set<string>();
  for (const phase of params.plan.phases) {
    for (const step of phase.steps) {
      for (const path of stepWritePaths(step)) unique.add(path);
    }
  }
  if (unique.size === 0) {
    return { plan: params.plan, narrowedCount: 0 };
  }

  try {
    const partition = await params.port.partitionWritable([...unique]);
    for (const path of partition.writable) cache.set(path, true);
    for (const path of partition.generated) cache.set(path, false);
  } catch {
    // Port failure must not block planning — keep authored write lists.
    return { plan: params.plan, narrowedCount: 0 };
  }

  let narrowedCount = 0;
  const phases = params.plan.phases.map((phase) => ({
    ...phase,
    steps: phase.steps.map((step) => {
      const paths = stepWritePaths(step);
      if (paths.length === 0) return step;
      const writable = paths.filter((path) => cache.get(path) !== false);
      const dropped = paths.length - writable.length;
      if (dropped === 0) return step;
      narrowedCount += dropped;
      // Explicit empty write = this step has no direct edit targets left.
      return { ...step, write: writable };
    }),
  }));

  return { plan: { ...params.plan, phases }, narrowedCount };
}

function stepWritePaths(step: {
  write?: readonly string[];
  targetRefs: readonly string[];
}): string[] {
  return [
    ...new Set(
      (step.write !== undefined ? step.write : step.targetRefs)
        .map((path) => path.trim())
        .filter(Boolean),
    ),
  ];
}
