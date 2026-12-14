import type { MemoryFact, MemoryForgetParsedInput } from "../../contracts";
import { pruneUnusedResidue } from "../../helpers/forget/pruneUnusedResidue";

/** Select fact ids to forget by id, source ids, or unused residue. */
export function forgetMemoryFacts(params: {
  facts: readonly MemoryFact[];
  input: MemoryForgetParsedInput;
}): string[] {
  const sourceIds = new Set(params.input.sourceIds ?? []);
  const residue =
    params.input.pruneResidue === true
      ? new Set(
          pruneUnusedResidue(
            params.facts,
            params.input.now ? new Date(params.input.now) : new Date(),
          ),
        )
      : new Set<string>();
  return params.facts
    .filter((fact) => {
      if (params.input.id && fact.id === params.input.id) {
        return true;
      }
      if (residue.has(fact.id)) {
        return true;
      }
      if (sourceIds.size === 0) {
        return false;
      }
      return fact.sourceIds.some((id) => sourceIds.has(id));
    })
    .map((fact) => fact.id);
}
