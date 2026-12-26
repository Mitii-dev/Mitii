import type { PlanStep } from "../contracts";
import { constraintExcludesSurface } from "./DiscoveryEvidenceReasons";

export function planStepWritePaths(step: {
  write?: readonly string[];
  targetRefs: readonly string[];
}): string[] {
  if (step.write !== undefined) {
    return uniquePaths(step.write);
  }
  return uniquePaths(step.targetRefs);
}

/**
 * Split a plan step into write, scope, and read lists.
 * Constraint-excluded paths leave every list. Verify steps never settle writes.
 * Omitted write still falls back to remaining targetRefs so old plans settle.
 */
export function sanitizePlanStepPaths(params: {
  step: PlanStep;
  constraints: readonly string[];
  changeLike: boolean;
  verifyPhase: boolean;
}): PlanStep | undefined {
  const { step, constraints } = params;
  const allowed = (paths: readonly string[] | undefined) =>
    uniquePaths(paths ?? []).filter(
      (path) => !constraintExcludesSurface(constraints, path, step.intent),
    );

  const targetRefs = allowed(step.targetRefs);
  const mustReadIn = allowed(step.mustRead);
  const writeExplicit = step.write !== undefined;
  let write = writeExplicit ? allowed(step.write) : [];

  if (params.verifyPhase) {
    write = [];
  } else if (!writeExplicit && params.changeLike) {
    write = [...targetRefs];
  }

  const writeSet = new Set(write);
  const scopeOnly = targetRefs.filter((path) => !writeSet.has(path));
  const mustRead = uniquePaths([...mustReadIn, ...scopeOnly])
    .filter((path) => !writeSet.has(path))
    .slice(0, 8);

  if (params.changeLike && write.length === 0 && targetRefs.length === 0) {
    return undefined;
  }

  const next: PlanStep = {
    ...step,
    targetRefs: uniquePaths([...write, ...targetRefs]).slice(0, 32),
    ...(params.verifyPhase || writeExplicit || write.length > 0
      ? { write: write.slice(0, 16) }
      : {}),
    ...(mustRead.length > 0 ? { mustRead } : { mustRead: undefined }),
  };
  if (mustRead.length === 0) {
    delete next.mustRead;
  }
  if (params.verifyPhase) {
    next.write = [];
  }
  return next;
}

function uniquePaths(paths: readonly string[]): string[] {
  return [
    ...new Set(
      paths
        .map((path) => path.replace(/\\/g, "/").trim())
        .filter((path) => path.length > 0),
    ),
  ];
}
