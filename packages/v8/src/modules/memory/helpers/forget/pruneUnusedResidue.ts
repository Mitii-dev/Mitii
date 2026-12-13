import type { MemoryFact } from "../../contracts";

const RESIDUE_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** Unused finish residue can be forgotten without touching pinned facts. */
export function pruneUnusedResidue(
  facts: readonly MemoryFact[],
  now: Date = new Date(),
): string[] {
  return facts
    .filter((fact) => {
      if (fact.pinned || fact.isLatest === false) return false;
      if (!fact.tags.includes("runtime_finish")) return false;
      if (fact.accessCount > 0) return false;
      const age = now.getTime() - Date.parse(fact.createdAt);
      return Number.isFinite(age) && age >= RESIDUE_AGE_MS;
    })
    .map((fact) => fact.id);
}
