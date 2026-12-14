import { realpathSync } from 'node:fs';

/**
 * Seatbelt matches operations against fully resolved paths, so a rule written
 * for a symlinked location (a temp directory, a workspace under a symlinked
 * home) never fires. Each path is kept as written and followed by its
 * resolved form when that differs.
 */
export function withResolvedAliases(paths: readonly string[]): string[] {
  const result: string[] = [];
  for (const path of paths) {
    result.push(path);
    try {
      const resolved = realpathSync(path);
      if (resolved !== path) result.push(resolved);
    } catch {
      // Missing paths cannot be aliased; the rule keeps its written form.
    }
  }
  return [...new Set(result)];
}
