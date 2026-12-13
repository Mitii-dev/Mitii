import type { MemoryFact } from "../../contracts";
import type { MemoryLane } from "../../rules/lanes";

/** Assign a retrieve lane from type, tags, and claim key. */
export function tagMemoryLane(
  fact: Pick<MemoryFact, "type" | "tags" | "claimKey" | "files">,
): MemoryLane {
  const key = fact.claimKey ?? "";
  if (fact.tags.includes("repository_note")) {
    return "repository";
  }
  if (key.startsWith("loc:") || fact.type === "workflow") {
    return "procedural";
  }
  if (key.startsWith("pref:") || fact.type === "preference") {
    return key.startsWith("rule:") ? "procedural" : "semantic";
  }
  if (
    key.startsWith("phase:") ||
    key.startsWith("run:") ||
    fact.tags.includes("runtime_finish") ||
    fact.type === "bug"
  ) {
    return "episodic";
  }
  if (key.startsWith("entity:") || (fact.files.length > 0 && fact.type === "architecture")) {
    return fact.type === "architecture" ? "semantic" : "entity";
  }
  return "semantic";
}
