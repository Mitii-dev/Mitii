/**
 * Count observed listing entries and grouped paths for layout inventory.
 */
export function inventoryObservedCorpus(params: {
  filesRead: readonly { path: string }[];
  listings?: readonly { path: string; entries: readonly string[] }[];
  searchHits?: readonly { path: string }[];
}): string[] {
  const facts: string[] = [];
  for (const listing of params.listings ?? []) {
    if (listing.entries.length === 0) continue;
    facts.push(
      `Inventory ${listing.path}: ${listing.entries.length} entries (${listing.entries.slice(0, 12).join(", ")})`,
    );
    if (facts.length >= 8) break;
  }

  const recordPaths = [
    ...new Set(
      [
        ...params.filesRead.map((file) => file.path),
        ...(params.searchHits ?? []).map((hit) => hit.path),
      ].filter((path) => /(?:^|\/)(?:task\.ya?ml|manifest\.json)$/i.test(path)),
    ),
  ];
  if (recordPaths.length > 0) {
    const legacy = recordPaths.filter((path) =>
      /(?:^|\/)legacy\//i.test(path),
    ).length;
    const active = recordPaths.length - legacy;
    facts.unshift(
      `Observed ${recordPaths.length} case records: ${active} active and ${legacy} legacy`,
    );
  }

  const groups = new Map<string, number>();
  const paths = [
    ...params.filesRead.map((file) => file.path),
    ...(params.searchHits ?? []).map((hit) => hit.path),
    ...(params.listings ?? []).flatMap((listing) =>
      listing.entries.map((entry) =>
        listing.path ? `${listing.path.replace(/\/+$/, "")}/${entry}` : entry,
      ),
    ),
  ];
  for (const path of paths) {
    const parts = path.replace(/\\/g, "/").split("/").filter(Boolean);
    if (parts.length < 2) continue;
    const key = parts.slice(0, Math.min(3, parts.length - 1)).join("/");
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  for (const [key, count] of groups) {
    if (count < 2) continue;
    facts.push(`Observed ${count} paths under ${key}`);
    if (facts.length >= 12) break;
  }
  return facts;
}
