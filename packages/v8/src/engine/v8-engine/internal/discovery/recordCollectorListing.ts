import { DISCOVERY_OBSERVATION_LIMITS } from "../../../../modules/planning";
import type { DiscoveryObservationCollector } from "./discoveryTypes";

/**
 * Keep directory entries collected by engine discovery.
 */
export function recordCollectorListing(
  collector: DiscoveryObservationCollector,
  path: string | undefined,
  output: unknown,
): void {
  const listingPath = path?.trim();
  if (!listingPath) return;
  const entries = extractEntries(output);
  if (entries.length === 0) return;
  const listings = [...(collector.listings ?? [])].filter(
    (item) => item.path !== listingPath,
  );
  listings.push({
    path: listingPath,
    entries: entries.slice(0, DISCOVERY_OBSERVATION_LIMITS.maxListingEntries),
  });
  collector.listings = listings.slice(-DISCOVERY_OBSERVATION_LIMITS.maxListings);
}

function extractEntries(output: unknown): string[] {
  const record =
    output && typeof output === "object" && !Array.isArray(output)
      ? (output as Record<string, unknown>)
      : undefined;
  const raw = Array.isArray(output)
    ? output
    : Array.isArray(record?.entries)
      ? record.entries
      : Array.isArray(record?.tree)
        ? record.tree
        : [];
  return raw
    .map((item) => {
      if (typeof item === "string") return item.slice(0, 200);
      if (item && typeof item === "object" && "name" in item) {
        const name = (item as { name?: unknown }).name;
        return typeof name === "string" ? name.slice(0, 200) : "";
      }
      return "";
    })
    .filter(Boolean);
}
