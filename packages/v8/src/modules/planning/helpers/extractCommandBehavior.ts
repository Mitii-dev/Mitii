/**
 * Capture current command behavior lines from source excerpts.
 */
export function extractCommandBehavior(
  path: string,
  excerpt: string,
): string[] {
  const facts: string[] = [];
  for (const raw of excerpt.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (
      !/\b(?:JSON\.stringify|writeFile|stdout|text\/html|process\.argv|--json|--open|--dry-run|generateCasesBrowser|cases\.html)\b/.test(
        line,
      )
    ) {
      continue;
    }
    facts.push(`${path} behavior: ${line.slice(0, 160)}`);
    if (facts.length >= 3) break;
  }
  return facts;
}
