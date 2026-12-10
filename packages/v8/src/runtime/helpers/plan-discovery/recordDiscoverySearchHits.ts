import type { DiscoveryObservation } from "../../../modules/planning";

/**
 * Store matched file paths from glob and search results.
 */
export function recordDiscoverySearchHits(
  observation: DiscoveryObservation,
  outputText: string,
  fallback: string | undefined,
  reason: string,
): void {
  const paths = extractHitPaths(outputText);
  const hits = paths.length > 0 ? paths : fallback ? [fallback] : [];
  const existing = [...(observation.searchHits ?? [])];
  for (const path of hits) {
    if (existing.some((hit) => hit.path === path)) continue;
    existing.push({ path, reason });
  }
  observation.searchHits = existing.slice(0, 40);
}

function extractHitPaths(outputText: string): string[] {
  try {
    const parsed = JSON.parse(outputText) as unknown;
    const matches = collectPaths(parsed);
    return [...new Set(matches)].slice(0, 40);
  } catch {
    return [];
  }
}

function collectPaths(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((item) => collectPaths(item));
  }
  if (!value || typeof value !== "object") {
    return typeof value === "string" && value.includes("/") ? [value] : [];
  }
  const record = value as Record<string, unknown>;
  const direct = ["path", "file", "relativePath"]
    .map((key) => record[key])
    .filter((item): item is string => typeof item === "string" && item.length > 0);
  const nested = ["matches", "results", "hits", "files"].flatMap((key) =>
    collectPaths(record[key]),
  );
  return [...direct, ...nested];
}
