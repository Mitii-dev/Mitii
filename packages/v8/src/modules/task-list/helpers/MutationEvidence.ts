import { normalizeTaskPath, taskPathsMatch } from "./SerializeTaskBrief";

/**
 * Structured workspace mutation from a successful tool call.
 * Settlement matches write targets against this evidence — not action text.
 */
export type MutationEvidence =
  | { kind: "write"; path: string }
  | { kind: "delete"; path: string }
  | { kind: "move"; from: string; to: string };

/** Flatten mutations to paths for display, git, and legacy callers. */
export function mutationEvidencePaths(
  mutations: readonly MutationEvidence[],
): string[] {
  const out: string[] = [];
  for (const mutation of mutations) {
    if (mutation.kind === "move") {
      const from = mutation.from.trim();
      const to = mutation.to.trim();
      if (from) out.push(from);
      if (to) out.push(to);
      continue;
    }
    const path = mutation.path.trim();
    if (path) out.push(path);
  }
  return [...new Set(out)];
}

/**
 * True when a write target is covered by mutation evidence.
 * Moves satisfy both from and to (including files under a moved directory).
 */
export function writeTargetSatisfiedByMutations(
  target: string,
  mutations: readonly MutationEvidence[],
): boolean {
  const normalized = normalizeTaskPath(target).toLowerCase();
  if (!normalized) return false;
  for (const mutation of mutations) {
    if (mutation.kind === "move") {
      if (pathCoversTarget(mutation.from, normalized)) return true;
      if (pathCoversTarget(mutation.to, normalized)) return true;
      continue;
    }
    if (pathCoversTarget(mutation.path, normalized)) return true;
  }
  return false;
}

/** Cover via exact/suffix match or ancestor directory of the target. */
function pathCoversTarget(candidateRaw: string, targetNormalized: string): boolean {
  const candidate = normalizeTaskPath(candidateRaw).toLowerCase();
  if (!candidate) return false;
  if (taskPathsMatch(targetNormalized, candidate)) return true;
  return targetNormalized.startsWith(`${candidate}/`);
}

/** Turn flat changed-path lists into write mutations (legacy callers). */
export function mutationsFromChangedPaths(
  paths: readonly string[] | undefined,
): MutationEvidence[] {
  if (!paths?.length) return [];
  const out: MutationEvidence[] = [];
  const seen = new Set<string>();
  for (const path of paths) {
    const trimmed = path.trim();
    if (!trimmed) continue;
    const key = `write:${normalizeTaskPath(trimmed).toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: "write", path: trimmed });
  }
  return out;
}

/** Merge mutation lists, preserving order and dropping duplicates. */
export function mergeMutationEvidence(
  ...groups: Array<readonly MutationEvidence[] | undefined>
): MutationEvidence[] {
  const out: MutationEvidence[] = [];
  const seen = new Set<string>();
  for (const group of groups) {
    if (!group) continue;
    for (const mutation of group) {
      const key = mutationKey(mutation);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(mutation);
    }
  }
  return out;
}

function mutationKey(mutation: MutationEvidence): string {
  if (mutation.kind === "move") {
    return `move:${normalizeTaskPath(mutation.from).toLowerCase()}=>${normalizeTaskPath(mutation.to).toLowerCase()}`;
  }
  return `${mutation.kind}:${normalizeTaskPath(mutation.path).toLowerCase()}`;
}
