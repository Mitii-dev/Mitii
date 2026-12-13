import { resolveEntities } from "./resolveEntities";

/** Resolve entity names from a note and keep the live file anchors. */
export function linkEntityNotes(input: {
  content: string;
  files?: readonly string[];
}): { entities: string[]; files: string[]; tags: string[] } {
  const linked = resolveEntities(input);
  return {
    ...linked,
    tags: linked.entities.map(
      (name) => `entity:${name.toLowerCase().replace(/\s+/g, "-").slice(0, 64)}`,
    ),
  };
}
