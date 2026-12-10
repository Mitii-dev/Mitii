import type { DiscoveryObservation } from "../../../modules/planning";

/**
 * Keep directory entries so later planning can see neighboring tests.
 */
export function recordDiscoveryListing(
  observation: DiscoveryObservation,
  path: string,
  outputText: string,
): void {
  const entries = extractEntries(outputText);
  if (!path.trim() || entries.length === 0) return;
  const listings = [...(observation.listings ?? [])].filter(
    (item) => item.path !== path,
  );
  listings.push({ path, entries: entries.slice(0, 40) });
  observation.listings = listings.slice(-12);
}

function extractEntries(outputText: string): string[] {
  try {
    const parsed = JSON.parse(outputText) as unknown;
    if (!parsed || typeof parsed !== "object") return [];
    const record = parsed as Record<string, unknown>;
    const raw = Array.isArray(record.entries)
      ? record.entries
      : Array.isArray(record.tree)
        ? record.tree
        : [];
    return raw
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "name" in item) {
          const name = (item as { name?: unknown }).name;
          return typeof name === "string" ? name : "";
        }
        return "";
      })
      .filter(Boolean)
      .slice(0, 40);
  } catch {
    return [];
  }
}
