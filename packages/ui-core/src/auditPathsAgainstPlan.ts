/**
 * G9 — classify working-tree / PR paths against plan write targets.
 * Pure host/CI helper; does not mutate or invent targets.
 */

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

function isUnder(path: string, root: string): boolean {
  const p = normalizePath(path);
  const r = normalizePath(root);
  return p === r || p.startsWith(`${r}/`);
}

function pathTouched(target: string, changedPaths: readonly string[]): boolean {
  const t = normalizePath(target);
  return changedPaths.some((file) => {
    const f = normalizePath(file);
    return isUnder(f, t) || isUnder(t, f);
  });
}

export type PlanPathAudit = {
  /** Changed paths that match a plan target (or nest under one). */
  plannedTouched: string[];
  /** Changed paths outside plan write targets. */
  scopeCreep: string[];
  /** Plan targets with no matching changed path. */
  untouchedTargets: string[];
};

/**
 * Diff changed paths against declared plan write targets.
 */
export function classifyPathsAgainstPlanTargets(input: {
  planTargets: readonly string[];
  changedPaths: readonly string[];
}): PlanPathAudit {
  const targets = [
    ...new Set(
      input.planTargets
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
        .map(normalizePath),
    ),
  ];
  const changed = [
    ...new Set(
      input.changedPaths
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
        .map(normalizePath),
    ),
  ];

  const plannedTouched = changed.filter((path) =>
    targets.some((target) => isUnder(path, target) || isUnder(target, path)),
  );
  const scopeCreep = changed.filter((path) => !plannedTouched.includes(path));
  const untouchedTargets = targets.filter(
    (target) => !pathTouched(target, changed),
  );

  return { plannedTouched, scopeCreep, untouchedTargets };
}
