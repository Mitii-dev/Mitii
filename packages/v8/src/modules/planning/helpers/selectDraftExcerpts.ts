import type { DiscoveryFileRef } from "../contracts";

const TOTAL_LIMIT = 18_000;

/**
 * Choose excerpts for the draft prompt, preferring source files with content.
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
  const selected: Array<{
    path: string;
    excerpt: string;
    truncated?: boolean;
    eof?: boolean;
  }> = [];
  let used = 0;
  for (const file of ranked) {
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
  if (/(^|\/)package\.json$/i.test(file.path)) value += 2;
  if (/(^|\/)(src|lib|app)\//i.test(file.path)) value += 1;
  return value;
}
