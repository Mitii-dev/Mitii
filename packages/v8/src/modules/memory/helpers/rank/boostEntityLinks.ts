import type { ScoredMemory } from "./diversity";
import { extractEntitiesFromQuery } from "../extract/extractEntities";
import { indexEntityMemoryIds } from "../extract/indexEntityMemoryIds";

/** Boost facts linked to an entity or file named by this ask. */
export function boostEntityLinks(
  scored: readonly ScoredMemory[],
  query: string,
  fileTargets: readonly string[] = [],
): ScoredMemory[] {
  const index = indexEntityMemoryIds(scored.map((row) => row.fact));
  const needles = [
    ...extractEntitiesFromQuery(query),
    ...fileTargets,
  ]
    .map((value) => value.trim().toLowerCase().replace(/\\/g, "/").replace(/^\.\//, ""))
    .filter((value) => value.length > 0);
  if (needles.length === 0) return [...scored];

  const linked = new Set<string>();
  for (const needle of needles) {
    for (const id of index.get(needle) ?? []) linked.add(id);
    for (const [key, ids] of index) {
      if (key === needle || key.endsWith(`/${needle}`) || needle.endsWith(`/${key}`)) {
        for (const id of ids) linked.add(id);
      }
    }
  }
  if (linked.size === 0) return [...scored];
  return scored
    .map((row) =>
      linked.has(row.fact.id) ? { ...row, score: row.score + 0.04 } : row,
    )
    .sort((left, right) => right.score - left.score);
}
