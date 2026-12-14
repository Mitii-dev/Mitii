export interface SelectedMemoryFact {
  id: string;
  content: string;
}

/** Stable ids for the memory slice already chosen for this turn. */
export function selectedMemoryFactsFromItems(
  items: readonly string[] | undefined,
): SelectedMemoryFact[] {
  return (items ?? [])
    .map((content, index) => ({
      id: `memory-${index + 1}`,
      content: content.trim(),
    }))
    .filter((fact) => fact.content.length > 0);
}
