/**
 * Reject titles that are focus/pin path dumps, not work steppers.
 * Stops finish answer-scraping from inventing "`folders` and `folders/files`"
 * as the Plan Continue row.
 */

function looksLikeBarePath(text: string): boolean {
  const t = text.trim();
  return (
    /^(?:[\w@.-]+\/)+[\w@.-]+(?:\.\w+)?$/.test(t) || /^(?:\.\.?\/)/.test(t)
  );
}

export function isPathDumpTitle(text: string): boolean {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (trimmed.length === 0) return true;

  // Single backticked path token.
  if (/^`[^`]+`$/.test(trimmed)) return true;

  // Bare structural path (no spaces).
  if (looksLikeBarePath(trimmed)) return true;

  // Several path tokens joined by and / comma / &.
  // Example: `folders` and `folders/files`
  const parts = trimmed
    .split(/\s*(?:,|&|and)\s*/i)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (
    parts.length >= 2 &&
    parts.every(
      (part) => /^`[^`]+`$/.test(part) || looksLikeBarePath(part),
    )
  ) {
    return true;
  }

  // Focus-system metadata labels that are not workspace work.
  const unquoted = trimmed.replace(/`/g, "");
  if (/^folders(?:\s*\/\s*files)?$/i.test(unquoted)) return true;
  if (/^folders\s+and\s+folders\/files$/i.test(unquoted)) return true;

  return false;
}
