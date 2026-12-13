import type { MemoryFact } from "../../contracts";
import { tagMemoryLane } from "../../helpers/inject/tagMemoryLane";
import type { MemoryLane } from "../../rules/lanes";

/** Attach lane tags used by retrieve output. Ranking stays in earlier steps. */
export function selectMemoryLanes(
  facts: readonly MemoryFact[],
): Array<{ fact: MemoryFact; lane: MemoryLane }> {
  return facts.map((fact) => ({ fact, lane: tagMemoryLane(fact) }));
}
