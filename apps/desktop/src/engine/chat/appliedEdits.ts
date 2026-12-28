/**
 * Holds the diff of each applied file mutation until its `tool_completed`
 * event is streamed, so the chat can show the code that call changed.
 */

import type { DesktopFileChangeEntry } from '../../shared/fileChanges.js';
import { buildLineDiff } from './lineDiff.js';

interface ObservedMutation {
  callId: string;
  toolName: string;
  files: readonly { path: string; before: string | null; after: string | null }[];
}

const MAX_PENDING = 64;
const MAX_DIFF_CHARS = 6_000;

function clipDiff(diff: string): string {
  if (diff.length <= MAX_DIFF_CHARS) return diff;
  const cut = diff.lastIndexOf('\n', MAX_DIFF_CHARS);
  return diff.slice(0, cut > 0 ? cut : MAX_DIFF_CHARS);
}

export class AppliedEditStore {
  private readonly pending = new Map<string, DesktopFileChangeEntry[]>();

  record(mutation: ObservedMutation): void {
    const entries: DesktopFileChangeEntry[] = [];
    for (const file of mutation.files) {
      const { diff, additions, deletions } = buildLineDiff(
        file.path,
        file.before ?? '',
        file.after ?? '',
      );
      if (!diff) continue;
      entries.push({
        path: file.path,
        status: file.before === null ? 'A' : file.after === null ? 'D' : 'M',
        additions,
        deletions,
        patchPreview: clipDiff(diff),
      });
    }
    if (entries.length === 0) return;
    this.pending.set(mutation.callId, entries);
    if (this.pending.size > MAX_PENDING) {
      const oldest = this.pending.keys().next().value;
      if (oldest !== undefined) this.pending.delete(oldest);
    }
  }

  /** Attach recorded edits to the matching successful `tool_completed`. */
  attach<T extends { type: string }>(event: T): T {
    if (event.type !== 'tool_completed') return event;
    const { callId, status } = event as { callId?: unknown; status?: unknown };
    if (typeof callId !== 'string') return event;
    const edits = this.pending.get(callId);
    if (!edits) return event;
    this.pending.delete(callId);
    return status === 'succeeded' ? { ...event, appliedEdits: edits } : event;
  }
}

const stores = new WeakMap<object, AppliedEditStore>();

export function bindAppliedEdits(client: object, store: AppliedEditStore): void {
  stores.set(client, store);
}

export function appliedEditsFor(client: object): AppliedEditStore | undefined {
  return stores.get(client);
}
