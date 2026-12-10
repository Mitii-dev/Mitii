const PATH_LIKE =
  /(?:^|[\s`"'(])((?:[\w.-]+\/)+[\w./-]+)/g;

/**
 * Find cited paths that discovery never observed.
 */
export function checkCitedPaths(
  text: string,
  observed: readonly string[],
): string[] {
  const known = observed.map((path) => path.replace(/\\/g, "/"));
  if (known.length === 0) return [];
  const missing: string[] = [];
  for (const match of text.matchAll(PATH_LIKE)) {
    const cited = (match[1] ?? "").replace(/[.,;:]+$/, "");
    if (!cited.includes("/")) continue;
    if (known.some((path) => path === cited || path.endsWith(`/${cited}`) || path.includes(cited))) {
      continue;
    }
    const leaf = cited.split("/").pop() ?? "";
    const relocated = known.find(
      (path) => leaf.length > 2 && path.endsWith(`/${leaf}`) && path !== cited,
    );
    if (relocated && !missing.includes(cited)) missing.push(cited);
    if (missing.length >= 8) break;
  }
  return missing;
}
