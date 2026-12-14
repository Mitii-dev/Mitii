import type { MemoryFact } from "../../contracts";

function entityKey(value: string): string {
  return value.trim().toLowerCase().replace(/\\/g, "/").replace(/^\.\//, "");
}

/** Map each entity or file anchor to the memory ids that name it. */
export function indexEntityMemoryIds(
  facts: readonly Pick<
    MemoryFact,
    "id" | "concepts" | "files" | "tags" | "isLatest"
  >[],
): Map<string, string[]> {
  const index = new Map<string, string[]>();
  const add = (raw: string, id: string): void => {
    const key = entityKey(raw);
    if (!key) return;
    const current = index.get(key) ?? [];
    if (!current.includes(id)) current.push(id);
    index.set(key, current);
  };

  for (const fact of facts) {
    if (fact.isLatest === false) continue;
    for (const concept of fact.concepts) add(concept, fact.id);
    for (const file of fact.files) add(file, fact.id);
    for (const tag of fact.tags) {
      if (tag.startsWith("entity:")) add(tag.slice("entity:".length), fact.id);
    }
  }
  return index;
}
