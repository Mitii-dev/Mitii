/**
 * Cheap path-like focus extraction for Orient (§4.3).
 * Mentions become focus — never mutationFence by themselves.
 */

const PATH_LIKE =
  /(?:@)?((?:[\w.@+-]+\/)+[\w.@+-]+(?:\.[\w.+-]+)?|[\w.@+-]+\.[\w.+-]+)/g;

/**
 * A dotted token whose segments are all numeric (IPv4 address, version
 * number) names a network endpoint or a release, never a workspace entry.
 */
function isNumericDottedToken(value: string): boolean {
  return /^\d+(?:\.\d+)+$/.test(value);
}

/**
 * A quoted span that contains a call expression is code the user pasted or
 * described (`node -e "console.log(process.version)"`), not a file reference.
 */
const QUOTED_CALL_EXPRESSION = /(["`])[^"`\n]{0,200}\w\([^"`\n]{0,200}\1/g;

export function extractFocusPaths(text: string, limit = 12): string[] {
  const hits: string[] = [];
  const prose = text.replace(QUOTED_CALL_EXPRESSION, (span) =>
    " ".repeat(span.length),
  );
  for (const match of prose.matchAll(PATH_LIKE)) {
    const raw = match[1];
    if (!raw) continue;
    // `name.member(` is a call expression, never a path.
    if (prose[(match.index ?? 0) + match[0].length] === "(") continue;
    const normalized = raw.replace(/\\/g, "/").replace(/\/+$/, "");
    if (normalized.length === 0 || isNumericDottedToken(normalized)) continue;
    hits.push(normalized);
  }
  return [...new Set(hits)].slice(0, limit);
}
