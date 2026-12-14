import type { MemoryInstructionDraft } from "./includePinnedMemory";
import { tagMemoryLane } from "./tagMemoryLane";
import type { MemoryFact } from "../../contracts";

/** Small stable index: operating map plus pinned preference titles. */
export function buildMemoryIndex(
  facts: readonly MemoryFact[],
): MemoryInstructionDraft[] {
  return facts
    .filter(
      (fact) =>
        fact.pinned === true &&
        fact.isLatest !== false &&
        (fact.claimKey?.startsWith("loc:") || fact.type === "preference"),
    )
    .sort((left, right) => {
      const rank = (fact: MemoryFact) =>
        fact.claimKey === "loc:map" ? 0 : fact.claimKey?.startsWith("loc:") ? 1 : 2;
      return rank(left) - rank(right);
    })
    .slice(0, 6)
    .map((fact) => ({
      id: fact.id,
      title: fact.title ?? `Memory (${fact.scope.kind})`,
      content: fact.content.trim(),
      priority: 100,
      lane: tagMemoryLane(fact),
      provenance: {
        memoryId: fact.id,
        source: "memory" as const,
        scopeKind: fact.scope.kind,
        score: 1,
        privacy: fact.privacy,
        createdAt: fact.createdAt,
      },
    }));
}

/** Tag a retrieved fact with its lane for the memory section. */
export function formatMemoryInject(block: {
  content: string;
  lane?: string;
}): string {
  const lane = block.lane ?? "semantic";
  return `[${lane}] ${block.content.trim()}`;
}
