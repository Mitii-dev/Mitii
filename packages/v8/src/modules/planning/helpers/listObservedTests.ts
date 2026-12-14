const TEST_PATH =
  /(?:^|\/)(?:tests?|__tests__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$/i;

/**
 * Test files already read or listed next to the inspected sources.
 */
export function listObservedTests(params: {
  filesRead: readonly { path: string }[];
  listings?: readonly { path: string; entries: readonly string[] }[];
  searchHits?: readonly { path: string }[];
}): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (path: string) => {
    const normalized = path.replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized || seen.has(normalized) || !TEST_PATH.test(normalized)) {
      return;
    }
    seen.add(normalized);
    found.push(normalized);
  };
  for (const file of params.filesRead) add(file.path);
  for (const hit of params.searchHits ?? []) add(hit.path);
  for (const listing of params.listings ?? []) {
    const dir = listing.path.replace(/\\/g, "/").replace(/\/+$/, "");
    for (const entry of listing.entries) {
      add(dir ? `${dir}/${entry}` : entry);
    }
  }
  return found.slice(0, 24);
}
