import { extractEntitiesFromQuery } from "./extractEntities";

/** Resolve entity names from a note and keep the live file anchors. */
export function resolveEntities(input: {
  content: string;
  files?: readonly string[];
}): { entities: string[]; files: string[] } {
  return {
    entities: extractEntitiesFromQuery(input.content).slice(0, 12),
    files: [...(input.files ?? [])]
      .map((path) => path.replace(/\\/g, "/").replace(/^\.\//, "").trim())
      .filter((path) => path.length > 0)
      .slice(0, 8),
  };
}
