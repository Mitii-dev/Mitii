import type { ScoredMemory } from "./diversity";

/** Boost hop-1 neighbors that share a file or concept with a top match. */
export function boostHopNeighbors(
  scored: readonly ScoredMemory[],
): ScoredMemory[] {
  const ranked = [...scored].sort((a, b) => b.score - a.score);
  const anchors = ranked.slice(0, 5);
  return scored
    .map((row) => {
      const shares = anchors.some(
        (anchor) =>
          anchor.fact.id !== row.fact.id &&
          anchor.score >= row.score &&
          (row.fact.files.some((file) => anchor.fact.files.includes(file)) ||
            row.fact.concepts.some((concept) =>
              anchor.fact.concepts.includes(concept),
            )),
      );
      return shares ? { ...row, score: row.score + 0.05 } : row;
    })
    .sort((left, right) => right.score - left.score);
}
