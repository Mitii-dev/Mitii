/**
 * Dig research leftovers are not user questions / clarify chips.
 * Shared by plan draft stamping and runtime evidence-gap gates.
 */

export function filterUserFacingEvidenceGaps(
  gaps: readonly string[],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of gaps) {
    const gap = raw.trim();
    if (!gap || isDigResearchTodoGap(gap)) continue;
    const key = gap.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(gap);
    if (out.length >= 5) break;
  }
  return out;
}

export function isDigResearchTodoGap(gap: string): boolean {
  const g = gap.trim().toLowerCase();
  if (!g) return true;
  if (
    /^(cases|catalog|scripts|packages|starters|docs|src|apps|packages\/[a-z0-9._-]+)\/?$/.test(
      g,
    )
  ) {
    return true;
  }
  if (
    /\b(unread|remaining|inspect|inventory|layout examples?|entry points?|metadata|generation script|loader\/discovery)\b/.test(
      g,
    )
  ) {
    return true;
  }
  if (
    /^(cases|catalog|scripts|packages|starters|docs|src|apps)(\/|\b)/.test(g)
  ) {
    return true;
  }
  if (
    /\b(file|folder|directory|path|surface)s?\b.{0,40}\b(read|unread|inspect|discover|research)\b/.test(
      g,
    )
  ) {
    return true;
  }
  if (/\bkeep (digging|researching|reading)\b/.test(g)) {
    return true;
  }
  return false;
}
