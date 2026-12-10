/**
 * Generic discovery coverage: a ready score is not enough to draft when
 * package manifests were seen and neighboring tests were not.
 */

export function discoveryCoverageIncomplete(observation: {
  filesRead?: readonly { path: string; truncated?: boolean; eof?: boolean }[];
  searchHits?: readonly { path: string }[];
  listings?: readonly { path: string; entries: readonly string[] }[];
}): boolean {
  const listed = (observation.listings ?? []).flatMap((listing) =>
    listing.entries.map((entry) =>
      `${listing.path.replace(/\\/g, "/").replace(/\/+$/, "")}/${entry}`,
    ),
  );
  const paths = [
    ...(observation.filesRead ?? []).map((file) => file.path),
    ...(observation.searchHits ?? []).map((hit) => hit.path),
    ...listed,
  ].map((path) => path.replace(/\\/g, "/"));
  if (paths.length === 0) return false;
  const sawManifest = paths.some((path) => /(^|\/)package\.json$/i.test(path));
  if (!sawManifest) return false;
  return !paths.some((path) => isTestPath(path));
}

function isTestPath(path: string): boolean {
  return (
    /(^|\/)(tests?|__tests__)\//i.test(path) ||
    /\.(test|spec)\.[cm]?[jt]sx?$/i.test(path)
  );
}
