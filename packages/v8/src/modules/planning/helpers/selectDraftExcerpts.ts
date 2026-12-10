import type { DiscoveryFileRef } from "../contracts";

const TOTAL_LIMIT = 18_000;
const DATA_FILE = /\.(?:ya?ml|json|toml)$/i;

/**
 * Choose excerpts for the draft prompt, preferring source files with content.
 * Data files keep reserved slots so sampled records stay available.
 */
export function selectDraftExcerpts(
  filesRead: readonly DiscoveryFileRef[],
): Array<{
  path: string;
  excerpt: string;
  truncated?: boolean;
  eof?: boolean;
}> {
  const ranked = [...filesRead].sort((left, right) => score(right) - score(left));
  const data = ranked.filter((file) => DATA_FILE.test(file.path) && file.excerpt?.trim());
  const rest = ranked.filter((file) => !data.includes(file));
  const ordered = [...data.slice(0, 6), ...rest, ...data.slice(6)];
  const selected: Array<{
    path: string;
    excerpt: string;
    truncated?: boolean;
    eof?: boolean;
  }> = [];
  let used = 0;
  for (const file of ordered) {
    const excerpt = file.excerpt?.trim();
    if (!excerpt) continue;
    if (used + excerpt.length > TOTAL_LIMIT && selected.length > 0) break;
    selected.push({
      path: file.path,
      excerpt,
      ...(typeof file.truncated === "boolean" ? { truncated: file.truncated } : {}),
      ...(typeof file.eof === "boolean" ? { eof: file.eof } : {}),
    });
    used += excerpt.length;
    if (selected.length >= 16) break;
  }
  return selected;
}

function score(file: DiscoveryFileRef): number {
  let value = file.excerpt ? 4 : 0;
  if (/\.(?:[cm]?[jt]sx?|json|md)$/i.test(file.path)) value += 2;
  if (DATA_FILE.test(file.path)) value += 3;
  if (/(^|\/)package\.json$/i.test(file.path)) value += 2;
  if (/(^|\/)(src|lib|app)\//i.test(file.path)) value += 1;
  return value;
}
