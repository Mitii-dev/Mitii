/**
 * Turns an `apply_patch` call's structured patches (`path`, `oldText`,
 * `newText`) into unified-diff text the chat can render before the edit lands.
 */

export interface PatchPreviewFile {
  path: string;
  additions: number;
  deletions: number;
  /** Unified diff text with one hunk per patch. */
  diff: string;
}

const MAX_FILES = 20;
const MAX_LINES_PER_SIDE = 200;

function splitLines(text: string): string[] {
  if (text === '') return [];
  const lines = text.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function clip(lines: string[]): { lines: string[]; omitted: number } {
  return lines.length > MAX_LINES_PER_SIDE
    ? {
        lines: lines.slice(0, MAX_LINES_PER_SIDE),
        omitted: lines.length - MAX_LINES_PER_SIDE,
      }
    : { lines, omitted: 0 };
}

function isPatch(
  value: unknown,
): value is { path: string; oldText: string; newText: string } {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.path === 'string' &&
    record.path.length > 0 &&
    typeof record.oldText === 'string' &&
    typeof record.newText === 'string'
  );
}

/** One preview entry per file; empty when the arguments carry no patches. */
export function buildPatchPreview(args: unknown): PatchPreviewFile[] {
  const patches = (args as { patches?: unknown } | null | undefined)?.patches;
  if (!Array.isArray(patches)) return [];
  const byPath = new Map<string, PatchPreviewFile>();
  for (const patch of patches) {
    if (!isPatch(patch)) continue;
    const entry = byPath.get(patch.path) ?? {
      path: patch.path,
      additions: 0,
      deletions: 0,
      diff: `--- a/${patch.path}\n+++ b/${patch.path}`,
    };
    if (!byPath.has(patch.path) && byPath.size >= MAX_FILES) continue;
    const removed = clip(splitLines(patch.oldText));
    const added = clip(splitLines(patch.newText));
    const lines = [
      `@@ -1,${removed.lines.length} +1,${added.lines.length} @@`,
      ...removed.lines.map((line) => `-${line}`),
      ...(removed.omitted > 0 ? [` … ${removed.omitted} more removed lines`] : []),
      ...added.lines.map((line) => `+${line}`),
      ...(added.omitted > 0 ? [` … ${added.omitted} more added lines`] : []),
    ];
    entry.diff = `${entry.diff}\n${lines.join('\n')}`;
    entry.deletions += splitLines(patch.oldText).length;
    entry.additions += splitLines(patch.newText).length;
    byPath.set(patch.path, entry);
  }
  return [...byPath.values()];
}
