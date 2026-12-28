/**
 * Matches a turn's git diffs to the edit rows that produced them so the
 * timeline can show each applied change as a code block under its row.
 */

import type { DesktopActivityItem } from '../../shared/activity.js';
import type {
  DesktopFileChangeEntry,
  DesktopFileChanges,
} from '../../shared/fileChanges.js';
import { parseUnifiedDiff, type DiffLine } from '../explorer/DiffView.js';
import { toolNameOf } from './activityView.js';
import { verbFor } from './activityVerbs.js';

function normalizePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

function samePath(a: string, b: string): boolean {
  const left = normalizePath(a);
  const right = normalizePath(b);
  return left === right || left.endsWith(`/${right}`) || right.endsWith(`/${left}`);
}

function isAppliedEdit(item: DesktopActivityItem): boolean {
  if (item.kind !== 'tool' || item.effect === 'process') return false;
  if (item.status === 'running' || item.status === 'failed' || item.status === 'cancelled') {
    return false;
  }
  return verbFor(toolNameOf(item)).glyph === 'edit' && Boolean(item.paths?.length);
}

/**
 * Row id → diffs to show under it. A row shows the edits its own call made.
 * Files without per-call edits fall back to the turn's diff, under the last
 * edit row that touched them.
 */
export function patchesByRow(
  rows: readonly DesktopActivityItem[],
  fileChanges: DesktopFileChanges | undefined,
): Map<string, DesktopFileChangeEntry[]> {
  const out = new Map<string, DesktopFileChangeEntry[]>();
  const covered: string[] = [];
  for (const row of rows) {
    if (!row.edits?.length) continue;
    out.set(row.id, row.edits);
    covered.push(...row.edits.map((edit) => edit.path));
  }
  if (!fileChanges) return out;
  for (const file of fileChanges.files) {
    if (!file.patchPreview?.trim()) continue;
    if (covered.some((path) => samePath(path, file.path))) continue;
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      const row = rows[i]!;
      if (!isAppliedEdit(row) || row.edits?.length) continue;
      if (!row.paths!.some((path) => samePath(path, file.path))) continue;
      out.set(row.id, [...(out.get(row.id) ?? []), file]);
      break;
    }
  }
  return out;
}

/** Diff lines without the git header (`diff --git`, `index`, `---`, `+++`). */
export function patchBodyLines(patch: string): DiffLine[] {
  const lines = parseUnifiedDiff(patch.replace(/\n$/, ''));
  const firstHunk = lines.findIndex((line) => line.kind === 'hunk');
  const body = firstHunk >= 0 ? lines.slice(firstHunk) : lines;
  return body.filter(
    (line) =>
      line.kind !== 'meta' && line.kind !== 'empty' && !line.text.startsWith('\\'),
  );
}
