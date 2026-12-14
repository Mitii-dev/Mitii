import {
  DISCOVERY_OBSERVATION_LIMITS,
  type DiscoveryFileRef,
  type DiscoveryObservation,
} from "../contracts";

const RECORD_FILE = /(?:^|\/)(?!package\.json$)[^/]+\.(?:ya?ml|json|toml)$/i;

/**
 * Keep discovery evidence inside the observation contract before schema parse.
 */
export function boundDiscoveryObservation(
  input: DiscoveryObservation,
): DiscoveryObservation {
  return {
    ...input,
    filesRead: boundDiscoveryFilesRead(input.filesRead ?? []),
    searchHits: (input.searchHits ?? []).slice(
      0,
      DISCOVERY_OBSERVATION_LIMITS.maxSearchHits,
    ),
    explicitTargets: (input.explicitTargets ?? []).slice(
      0,
      DISCOVERY_OBSERVATION_LIMITS.maxExplicitTargets,
    ),
    constraints: (input.constraints ?? [])
      .map((item) => item.slice(0, 500))
      .slice(0, DISCOVERY_OBSERVATION_LIMITS.maxConstraints),
    verificationHints: (input.verificationHints ?? []).slice(
      0,
      DISCOVERY_OBSERVATION_LIMITS.maxVerificationHints,
    ),
    notes: (input.notes ?? [])
      .map((item) => item.slice(0, 500))
      .slice(0, DISCOVERY_OBSERVATION_LIMITS.maxNotes),
    listings: (input.listings ?? [])
      .map((listing) => ({
        ...listing,
        entries: listing.entries
          .map((entry) => entry.slice(0, 200))
          .filter(Boolean)
          .slice(0, DISCOVERY_OBSERVATION_LIMITS.maxListingEntries),
      }))
      .filter((listing) => listing.path.trim().length > 0)
      .slice(0, DISCOVERY_OBSERVATION_LIMITS.maxListings),
  };
}

/**
 * Keep the most useful file reads when discovery exceeds the contract cap.
 */
export function boundDiscoveryFilesRead(
  files: readonly DiscoveryFileRef[],
): DiscoveryFileRef[] {
  const unique = uniqueByPath(files).map(boundFileRef).filter(Boolean) as DiscoveryFileRef[];
  if (unique.length <= DISCOVERY_OBSERVATION_LIMITS.maxFilesRead) return unique;

  const ranked = unique
    .map((file, index) => ({ file, index, score: fileScore(file, index) }))
    .sort((left, right) => right.score - left.score || right.index - left.index)
    .slice(0, DISCOVERY_OBSERVATION_LIMITS.maxFilesRead)
    .sort((left, right) => left.index - right.index);
  return ranked.map((item) => item.file);
}

function uniqueByPath(files: readonly DiscoveryFileRef[]): DiscoveryFileRef[] {
  const seen = new Map<string, DiscoveryFileRef>();
  for (const file of files) {
    const path = file.path.trim().replace(/\\/g, "/").replace(/^\.\//, "");
    if (!path) continue;
    seen.set(path, { ...file, path });
  }
  return [...seen.values()];
}

function boundFileRef(file: DiscoveryFileRef): DiscoveryFileRef | undefined {
  const path = file.path.trim().slice(0, 1_000);
  const reason = (file.reason ?? "").trim().slice(0, 500);
  if (!path || !reason) return undefined;
  const excerpt = file.excerpt?.trim().slice(0, DISCOVERY_OBSERVATION_LIMITS.maxExcerptChars);
  const symbols = (file.symbols ?? [])
    .map((name) => name.trim().slice(0, 200))
    .filter((name) => name.length > 0)
    .slice(0, 16);
  return {
    path,
    reason,
    ...(symbols.length > 0 ? { symbols } : {}),
    ...(excerpt ? { excerpt } : {}),
    ...(typeof file.truncated === "boolean" ? { truncated: file.truncated } : {}),
    ...(typeof file.eof === "boolean" ? { eof: file.eof } : {}),
    ...(typeof file.nextStartLine === "number" && file.nextStartLine > 0
      ? { nextStartLine: Math.min(file.nextStartLine, 1_000_000) }
      : {}),
  };
}

function fileScore(file: DiscoveryFileRef, index: number): number {
  let score = index / 1_000;
  if (RECORD_FILE.test(file.path)) score += 8;
  if (file.reason.includes("sample")) score += 6;
  if (file.excerpt) score += 4;
  if ((file.symbols?.length ?? 0) > 0) score += 1;
  if (/(?:^|\/)package\.json$/i.test(file.path)) score += 2;
  return score;
}
