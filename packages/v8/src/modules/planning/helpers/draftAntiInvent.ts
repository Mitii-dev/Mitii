/**
 * Dig-grounded draft hygiene: reject invented packages/trees that discovery
 * never observed (esp. scaffold remap inventing packages/cases).
 */

import type { DiscoveredPlanDraft, PlanningParsedInput } from "../contracts";

const PACKAGE_PREFIX = /^(packages\/[^/]+)/i;

export type DraftAntiInventResult = {
  ok: boolean;
  reasonCodes: string[];
  /** Paths that look invented relative to dig evidence. */
  inventedPaths: string[];
};

/**
 * True when the ask is layout/canonicalize/case-folder work — never invent a
 * parallel packages/* package for these.
 */
export function isLayoutCanonicalizeAsk(query: string): boolean {
  const text = query.trim();
  if (text.length === 0) return false;
  return (
    /\b(?:folder\s+structure|directory\s+layout|layout\s+migration|canonical\s+layout|case\s*\/\s*folder|case\s+folder)\b/i.test(
      text,
    ) ||
    /\b(?:migrate|rewrite).{0,80}\b(?:folder|layout|cases?|structure)\b/i.test(
      text,
    ) ||
    /\bcases\//i.test(text) ||
    /\bcase:(?:new|validate|dry-run)\b/i.test(text)
  );
}

/** Observed package prefixes + top-level roots from dig / scoped map. */
export function collectObservedPathRoots(
  input: PlanningParsedInput,
): string[] {
  const roots = new Set<string>();
  const push = (raw: string | undefined) => {
    const path = normalizePath(raw ?? "");
    if (!path) return;
    roots.add(path);
    const pkg = path.match(PACKAGE_PREFIX)?.[1];
    if (pkg) roots.add(pkg);
    const top = path.split("/")[0];
    if (top && !top.includes(".")) roots.add(top);
  };

  for (const file of input.discoveryBrief?.filesRead ?? []) {
    push(file.path);
  }
  for (const surface of input.discoveryBrief?.proposedChangeSurfaces ?? []) {
    push(surface.path);
  }
  for (const entry of input.scopedRepoMap?.entries ?? []) {
    push(entry.path);
  }
  for (const target of input.discoveryBrief?.targets ?? []) {
    push(target.value);
  }
  for (const hint of input.knownPathHints ?? []) {
    push(hint);
  }
  return [...roots];
}

export function assessDraftAntiInvent(params: {
  draft: DiscoveredPlanDraft;
  input: PlanningParsedInput;
}): DraftAntiInventResult {
  const observed = collectObservedPathRoots(params.input);
  const observedPackages = new Set(
    observed
      .map((path) => path.match(PACKAGE_PREFIX)?.[1])
      .filter((value): value is string => Boolean(value)),
  );
  const inventedPaths: string[] = [];
  const reasonCodes: string[] = [];

  const candidates: string[] = [];
  for (const step of params.draft.steps) {
    candidates.push(...step.targetRefs);
  }
  if (params.draft.proposedStructure) {
    for (const match of params.draft.proposedStructure.matchAll(
      /packages\/[A-Za-z][\w.-]*/g,
    )) {
      candidates.push(match[0]!);
    }
  }

  for (const raw of candidates) {
    const path = normalizePath(raw);
    const pkg = path.match(PACKAGE_PREFIX)?.[1];
    if (!pkg) continue;
    if (observedPackages.has(pkg)) continue;
    // Parent packages/ alone is not ownership evidence for a new child package.
    if (!inventedPaths.includes(pkg)) {
      inventedPaths.push(pkg);
    }
  }

  if (
    inventedPaths.length > 0 &&
    (isLayoutCanonicalizeAsk(params.input.query) ||
      observedPackages.size > 0)
  ) {
    reasonCodes.push("draft_invented_unobserved_package");
  }

  return {
    ok: reasonCodes.length === 0,
    reasonCodes,
    inventedPaths,
  };
}

/**
 * Drop write targets under packages that dig never observed.
 * Keeps non-package paths and observed packages.
 */
export function filterInventedPackageTargets(
  targetRefs: readonly string[],
  observedRoots: readonly string[],
): string[] {
  const observedPackages = new Set(
    observedRoots
      .map((path) => path.match(PACKAGE_PREFIX)?.[1])
      .filter((value): value is string => Boolean(value)),
  );
  if (observedPackages.size === 0) {
    return [...targetRefs];
  }
  return targetRefs.filter((raw) => {
    const path = normalizePath(raw);
    const pkg = path.match(PACKAGE_PREFIX)?.[1];
    if (!pkg) return true;
    return observedPackages.has(pkg);
  });
}

/**
 * Prefer verification commands that do not reference invented packages
 * (`packages/cases`, `@mitii/cases`, filter names, etc.).
 */
export function filterInventedVerificationCommands(
  commands: readonly string[],
  inventedPackages: readonly string[],
): string[] {
  if (inventedPackages.length === 0) return [...commands];
  return commands.filter((command) => {
    const lower = command.toLowerCase();
    return !inventedPackages.some((pkg) => {
      const pkgLower = pkg.toLowerCase();
      const shortName = pkgLower.replace(/^packages\//, "");
      return (
        lower.includes(pkgLower) ||
        lower.includes(`@/${shortName}`) ||
        lower.includes(`@mitii/${shortName}`) ||
        lower.includes(`/${shortName}`) ||
        new RegExp(`(?:^|[\\s"'=/])${escapeRegExp(shortName)}(?:$|[\\s"'])`).test(
          lower,
        )
      );
    });
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizePath(path: string): string {
  return path.trim().replace(/\\/g, "/").replace(/^\.\//, "");
}
