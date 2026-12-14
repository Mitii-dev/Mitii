import type { MemoryFact } from "../../contracts";

/** True when recorded file hashes no longer match the live hashes. */
export function memoryHashStale(
  fact: Pick<MemoryFact, "applicability">,
  currentHashes?: Record<string, string>,
): boolean {
  const recorded = fact.applicability?.fileHashes;
  if (!recorded || !currentHashes) return false;
  const liveByPath = new Map(
    Object.entries(currentHashes).map(([path, hash]) => [
      path.replace(/\\/g, "/").replace(/^\.\//, ""),
      hash,
    ]),
  );
  return Object.entries(recorded).some(([path, hash]) => {
    const key = path.replace(/\\/g, "/").replace(/^\.\//, "");
    const live = currentHashes[path] ?? liveByPath.get(key);
    return typeof live === "string" && live !== hash;
  });
}
