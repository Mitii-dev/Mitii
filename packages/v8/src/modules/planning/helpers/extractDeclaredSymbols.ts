/**
 * Collect declared function and export names from a source excerpt.
 */
export function extractDeclaredSymbols(excerpt: string): string[] {
  const names: string[] = [];
  const pattern =
    /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_][\w]*)|(?:export\s+)?(?:const|let|class)\s+([A-Za-z_][\w]*)/g;
  for (const match of excerpt.matchAll(pattern)) {
    const name = match[1] ?? match[2];
    if (!name || name.length < 3 || names.includes(name)) continue;
    names.push(name);
    if (names.length >= 16) break;
  }
  return names;
}
