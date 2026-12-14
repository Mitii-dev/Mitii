import type { MemoryLane } from "../../rules/lanes";

/** Prefer lanes that match the current ask. */
export function routeMemoryIntent(query: string): MemoryLane[] {
  const text = query.toLowerCase();
  if (/\b(where|log|logs|plan file|history|model-io|current run)\b/.test(text)) {
    return ["procedural", "semantic"];
  }
  if (/\b(prefer|preference|always|never)\b/.test(text)) {
    return ["semantic", "procedural"];
  }
  if (/\b(how do we|workflow|procedure)\b/.test(text)) {
    return ["procedural", "semantic"];
  }
  if (/\b(previous|last run|last time|episode|did we|continue|continuing)\b/.test(text)) {
    return ["episodic", "semantic"];
  }
  if (/\b(file|module|entity|symbol)\b/.test(text)) {
    return ["entity", "repository", "semantic"];
  }
  return ["semantic", "procedural"];
}
