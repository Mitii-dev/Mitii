import { describe, expect, it } from 'vitest';

import { AppliedEditStore } from '../src/engine/chat/appliedEdits.js';
import { buildLineDiff } from '../src/engine/chat/lineDiff.js';
import { appendActivity, runEventToActivity, type DesktopActivityItem } from '../src/shared/activity.js';
import { carryEditsForHistory, parseAppliedEdits } from '../src/shared/appliedEdits.js';
import { parseUnifiedDiff } from '../src/renderer/explorer/DiffView.js';

describe('buildLineDiff', () => {
  it('shows the changed lines with nearby context and real line numbers', () => {
    const before = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].join('\n');
    const after = ['a', 'b', 'c', 'D', 'e', 'f', 'g'].join('\n');
    const result = buildLineDiff('x.ts', before, after);
    expect(result).toMatchObject({ additions: 1, deletions: 1 });
    expect(result.diff.split('\n').slice(2)).toEqual([
      '@@ -2,5 +2,5 @@',
      ' b',
      ' c',
      '-d',
      '+D',
      ' e',
      ' f',
    ]);
  });

  it('splits distant changes into separate hunks', () => {
    const lines = Array.from({ length: 30 }, (_, i) => `l${i}`);
    const next = [...lines];
    next[2] = 'two';
    next.splice(25, 0, 'new');
    const parsed = parseUnifiedDiff(buildLineDiff('x', lines.join('\n'), next.join('\n')).diff);
    expect(parsed.filter((line) => line.kind === 'hunk')).toHaveLength(2);
    expect(parsed.find((line) => line.text === '+new')?.newNo).toBe(26);
  });

  it('handles created and unchanged files', () => {
    expect(buildLineDiff('n.ts', '', 'one\ntwo\n')).toMatchObject({ additions: 2, deletions: 0 });
    expect(buildLineDiff('n.ts', 'same\n', 'same\n').diff).toBe('');
  });

  it('falls back to a full replacement for very large rewrites', () => {
    const before = Array.from({ length: 1200 }, (_, i) => `a${i}`).join('\n');
    const after = Array.from({ length: 1200 }, (_, i) => `b${i}`).join('\n');
    expect(buildLineDiff('big', before, after)).toMatchObject({ additions: 1200, deletions: 1200 });
  });
});

describe('AppliedEditStore', () => {
  const mutation = {
    callId: 'c1',
    toolName: 'apply_patch',
    files: [{ path: 'src/a.ts', before: 'const a = 1;\n', after: 'const a = 2;\n' }],
  };
  const completed = {
    type: 'tool_completed',
    callId: 'c1',
    toolName: 'apply_patch',
    status: 'succeeded',
    summary: 'patches=1 paths=src/a.ts',
    at: new Date(0).toISOString(),
  };

  it('attaches the diff to the matching completed call once', () => {
    const store = new AppliedEditStore();
    store.record(mutation);
    const started = { ...completed, type: 'tool_started' };
    expect(store.attach(started)).toBe(started);
    const event = store.attach(completed) as typeof completed & { appliedEdits?: unknown };
    expect(parseAppliedEdits(event.appliedEdits)).toMatchObject([
      { path: 'src/a.ts', status: 'M', additions: 1, deletions: 1 },
    ]);
    expect(store.attach(completed)).toBe(completed);
  });

  it('drops edits for a failed call', () => {
    const store = new AppliedEditStore();
    store.record(mutation);
    const failed = { ...completed, status: 'failed' };
    expect(store.attach(failed)).toBe(failed);
  });

  it('lands on the running activity row when the call completes', () => {
    const store = new AppliedEditStore();
    store.record(mutation);
    const running = runEventToActivity({ ...completed, type: 'tool_started' })!;
    const done = runEventToActivity(store.attach(completed))!;
    const [row] = appendActivity([running], done);
    expect(row?.id).toBe(running.id);
    expect(row?.edits?.[0]?.patchPreview).toContain('+const a = 2;');
  });
});

describe('applied edit parsing and history', () => {
  const edit = { path: 'a.ts', status: 'M' as const, additions: 1, deletions: 0, patchPreview: '+x' };

  it('ignores malformed entries', () => {
    expect(parseAppliedEdits(undefined)).toEqual([]);
    expect(parseAppliedEdits([{ path: 'a.ts' }, null, edit])).toEqual([edit]);
  });

  it('keeps the newest edits within the history budget', () => {
    const row = (id: string, edits?: typeof edit[]): DesktopActivityItem => ({
      id, at: 0, kind: 'tool', title: id, ...(edits ? { edits } : {}),
    });
    const out = carryEditsForHistory([row('1', [edit]), row('2', [edit])], [row('1'), row('2')], 3);
    expect(out[0]?.edits).toBeUndefined();
    expect(out[1]?.edits).toEqual([edit]);
  });
});
