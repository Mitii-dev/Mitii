import type { MemoryFact } from "../../contracts";
import { estimateTokens } from "../../flow/steps/3-apply-budget";
import { tagMemoryLane } from "./tagMemoryLane";
import type { MemoryLane } from "../../rules/lanes";

export interface MemoryInstructionDraft {
  id: string;
  title?: string;
  content: string;
  priority: number;
  lane: MemoryLane;
  provenance: {
    memoryId: string;
    source: "memory";
    scopeKind: "user" | "workspace" | "project";
    score: number;
    privacy: "private" | "shareable";
    createdAt: string;
  };
}

/** Keep pinned operating-map and pinned preferences in the stable index. */
export function includePinnedMemory(params: {
  instructions: MemoryInstructionDraft[];
  candidates: readonly MemoryFact[];
  budgetTokens: number;
  maxFacts: number;
}): { instructions: MemoryInstructionDraft[]; included: boolean } {
  const selected = new Set(params.instructions.map((block) => block.id));
  const pinned = params.candidates.filter(
    (fact) =>
      fact.pinned === true &&
      fact.isLatest !== false &&
      (fact.claimKey?.startsWith("loc:") || fact.type === "preference"),
  );
  if (pinned.length === 0) {
    return { instructions: params.instructions, included: false };
  }

  const next = [...params.instructions];
  let used = next.reduce((sum, block) => sum + estimateTokens(block.content), 0);
  let included = false;

  for (const fact of pinned) {
    if (selected.has(fact.id)) {
      included = true;
      continue;
    }
    const tokens = estimateTokens(fact.content);
    if (used + tokens > params.budgetTokens) {
      continue;
    }
    if (next.length >= params.maxFacts) {
      const dropAt = [...next]
        .map((block, index) => ({ block, index }))
        .reverse()
        .find(
          (entry) =>
            !params.candidates.some(
              (factRow) =>
                factRow.id === entry.block.id &&
                factRow.pinned === true &&
                (factRow.claimKey?.startsWith("loc:") ||
                  factRow.type === "preference"),
            ),
        );
      if (!dropAt) {
        continue;
      }
      used -= estimateTokens(dropAt.block.content);
      next.splice(dropAt.index, 1);
    }
    next.unshift({
      id: fact.id,
      title: fact.title ?? `Memory (${fact.scope.kind})`,
      content: fact.content.trim(),
      priority: 100,
      lane: tagMemoryLane(fact),
      provenance: {
        memoryId: fact.id,
        source: "memory",
        scopeKind: fact.scope.kind,
        score: 1,
        privacy: fact.privacy,
        createdAt: fact.createdAt,
      },
    });
    selected.add(fact.id);
    used += tokens;
    included = true;
  }

  const mapFirst = [
    ...next.filter((block) =>
      pinned.some((fact) => fact.id === block.id && fact.claimKey?.startsWith("loc:")),
    ),
    ...next.filter(
      (block) =>
        !pinned.some((fact) => fact.id === block.id && fact.claimKey?.startsWith("loc:")),
    ),
  ];

  return { instructions: mapFirst, included };
}
