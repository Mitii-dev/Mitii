/** Code edits a completed tool call applied, carried on the desktop stream. */

import type { DesktopFileChangeEntry } from './fileChanges.js';

const STATUSES = new Set(['A', 'M', 'D', '?']);

export function parseAppliedEdits(value: unknown): DesktopFileChangeEntry[] {
  if (!Array.isArray(value)) return [];
  const out: DesktopFileChangeEntry[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const e = entry as Record<string, unknown>;
    if (typeof e.path !== 'string' || !e.path) continue;
    if (typeof e.patchPreview !== 'string' || !e.patchPreview) continue;
    out.push({
      path: e.path,
      status: (STATUSES.has(e.status as string) ? e.status : 'M') as DesktopFileChangeEntry['status'],
      additions: typeof e.additions === 'number' ? e.additions : 0,
      deletions: typeof e.deletions === 'number' ? e.deletions : 0,
      patchPreview: e.patchPreview,
    });
  }
  return out;
}

/** Characters of edit diffs kept per saved turn, newest edits first. */
export const HISTORY_EDITS_MAX_CHARS = 24_000;

/** Copy edits from `source` onto the compacted `target` rows within budget. */
export function carryEditsForHistory<T extends { id: string; edits?: DesktopFileChangeEntry[] }>(
  source: readonly T[],
  target: readonly T[],
  budget = HISTORY_EDITS_MAX_CHARS,
): T[] {
  const byId = new Map(source.filter((row) => row.edits?.length).map((row) => [row.id, row.edits!]));
  if (byId.size === 0) return [...target];
  let left = budget;
  const out = [...target];
  for (let i = out.length - 1; i >= 0; i -= 1) {
    const edits = byId.get(out[i]!.id);
    if (!edits) continue;
    const size = edits.reduce((sum, edit) => sum + (edit.patchPreview?.length ?? 0), 0);
    if (size > left) continue;
    left -= size;
    out[i] = { ...out[i]!, edits };
  }
  return out;
}
