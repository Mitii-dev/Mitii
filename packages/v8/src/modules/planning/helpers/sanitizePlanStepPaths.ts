import { normalizeRepoPathText } from "../../repository-state";
import type { PlanStep } from "../contracts";
import { PLAN_STEP_PATH_LIMITS } from "../rules";
import { constraintExcludesSurface } from "./DiscoveryEvidenceReasons";

export function planStepWritePaths(step: {
  write?: readonly string[];
  targetRefs: readonly string[];
}): string[] {
  if (step.write !== undefined) {
    return uniquePlanStepPaths(step.write);
  }
  return uniquePlanStepPaths(step.targetRefs);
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
    uniquePlanStepPaths(paths ?? []).filter(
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
  const mustRead = uniquePlanStepPaths([...mustReadIn, ...scopeOnly])
    .filter((path) => !writeSet.has(path))
    .slice(0, PLAN_STEP_PATH_LIMITS.mustRead);

  if (params.changeLike && write.length === 0 && targetRefs.length === 0) {
    return undefined;
  }

  // `write` keeps every path; splitOversizedWriteSteps enforces the per-step limit.
  const next: PlanStep = {
    ...step,
    targetRefs: uniquePlanStepPaths([...write, ...targetRefs]).slice(
      0,
      PLAN_STEP_PATH_LIMITS.targetRefs,
    ),
    ...(params.verifyPhase || writeExplicit || write.length > 0
      ? { write }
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

/** Repo-relative step paths without in-file locators (`#section`, `:12`), deduplicated. */
export function uniquePlanStepPaths(paths: readonly string[]): string[] {
  return [
    ...new Set(
      paths
        .map((path) => normalizeRepoPathText(path, { stripLocator: true }))
        .filter((path) => path.length > 0),
    ),
  ];
}
