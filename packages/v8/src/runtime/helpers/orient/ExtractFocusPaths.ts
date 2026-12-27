/**
 * Cheap path-like focus extraction for Orient (§4.3).
 * Mentions become focus — never mutationFence by themselves.
 */

const PATH_LIKE =
  /(@)?((?:[\w.@+-]+\/)+(?:[\w.@+-]+)?|[\w.@+-]+\.[\w.+-]+)/g;

/**
 * A dotted token whose segments are all numeric (IPv4 address, version
 * number) names a network endpoint or a release, never a workspace entry.
 */
function isNumericDottedToken(value: string): boolean {
  return /^\d+(?:\.\d+)+$/.test(value);
}

/** Single-letter dotted abbreviations such as `e.g` or `i.e`. */
function isDottedAbbreviation(value: string): boolean {
  return /^(?:[A-Za-z]\.)+[A-Za-z]$/.test(value);
}

/** The last segment names a file: it carries a letter-led extension. */
function namesFile(value: string): boolean {
  const last = value.split("/").pop() ?? "";
  const dot = last.lastIndexOf(".");
  if (dot < 0 || dot === last.length - 1) return false;
  return /^[A-Za-z][\w+-]{0,15}$/.test(last.slice(dot + 1));
}

function isKnownPath(value: string, known: readonly string[]): boolean {
  const lower = value.toLowerCase();
  return known.some(
    (path) => path === lower || path.startsWith(`${lower}/`) || lower.startsWith(`${path}/`),
  );
}

/**
 * A quoted span that contains a call expression is code the user pasted or
 * described (`node -e "console.log(process.version)"`), not a file reference.
 */
const QUOTED_CALL_EXPRESSION = /(["`])[^"`\n]{0,200}\w\([^"`\n]{0,200}\1/g;

/** Nested folder mentions (`a/b/c`) read as paths even without an extension. */
const MIN_BARE_PATH_SEGMENTS = 3;

/**
 * A focus path names a file (letter-led extension), is marked as a path by an
 * `@` mention, a `./` prefix, or a trailing `/`, nests at least three
 * segments, or matches a workspace path the host already reported. Bare
 * `word/word` prose such as `pass/fail` stays in the message but is not focus.
 */
export function extractFocusPaths(
  text: string,
  limit = 12,
  options: { knownPaths?: readonly string[] } = {},
): string[] {
  const known = (options.knownPaths ?? []).map((path) =>
    path.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "").toLowerCase(),
  );
  const hits: string[] = [];
  const prose = text.replace(QUOTED_CALL_EXPRESSION, (span) =>
    " ".repeat(span.length),
  );
  for (const match of prose.matchAll(PATH_LIKE)) {
    const raw = match[2];
    if (!raw) continue;
    // `name.member(` is a call expression, never a path.
    if (prose[(match.index ?? 0) + match[0].length] === "(") continue;
    const slashed = raw.replace(/\\/g, "/");
    const marked =
      Boolean(match[1]) || slashed.startsWith("./") || /\/$/.test(slashed);
    const normalized = slashed
      .replace(/^\.\//, "")
      .replace(/\/+$/, "")
      .replace(/\.+$/, "");
    if (normalized.length === 0 || isNumericDottedToken(normalized)) continue;
    if (isDottedAbbreviation(normalized)) continue;
    if (
      !marked &&
      !namesFile(normalized) &&
      normalized.split("/").length < MIN_BARE_PATH_SEGMENTS &&
      !isKnownPath(normalized, known)
    ) {
      continue;
    }
    hits.push(normalized);
  }
  return [...new Set(hits)].slice(0, limit);
}
