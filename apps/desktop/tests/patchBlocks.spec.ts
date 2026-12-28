import { describe, expect, it } from 'vitest';

import type { DesktopActivityItem } from '../src/shared/activity.js';
import type { DesktopFileChanges } from '../src/shared/fileChanges.js';
import { patchBodyLines, patchesByRow } from '../src/renderer/chat/patchBlocks.js';

const DIFF = [
  'diff --git a/src/a.ts b/src/a.ts',
  'index 111..222 100644',
  '--- a/src/a.ts',
  '+++ b/src/a.ts',
  '@@ -1,2 +1,2 @@',
  ' keep',
  '-old',
  '+new',
  '\\ No newline at end of file',
  '',
].join('\n');

function edit(id: string, paths: string[], overrides: Partial<DesktopActivityItem> = {}) {
  return {
    id,
    at: 1,
    kind: 'tool',
    toolName: 'apply_patch',
    title: 'Apply patch',
    status: 'done',
    paths,
    ...overrides,
  } satisfies DesktopActivityItem;
}

function changes(files: DesktopFileChanges['files']): DesktopFileChanges {
  return { files, totalAdditions: 1, totalDeletions: 1 };
}

describe('patchesByRow', () => {
  it('puts each diff under the last edit row that touched the file', () => {
    const rows = [edit('e1', ['src/a.ts']), edit('e2', ['./src/a.ts'])];
    const file = { path: 'src/a.ts', status: 'M' as const, additions: 1, deletions: 1, patchPreview: DIFF };
    const out = patchesByRow(rows, changes([file]));
    expect([...out.keys()]).toEqual(['e2']);
    expect(out.get('e2')).toEqual([file]);
  });

  it('shows each call its own edits and skips the turn-level fallback for them', () => {
    const own = (text: string) => ({
      path: 'src/a.ts', status: 'M' as const, additions: 1, deletions: 0, patchPreview: text,
    });
    const rows = [
      edit('e1', ['src/a.ts'], { edits: [own('@@ -1 +1 @@\n+one')] }),
      edit('e2', ['src/a.ts'], { edits: [own('@@ -1 +1 @@\n+two')] }),
    ];
    expect(patchesByRow(rows, undefined).get('e1')?.[0]?.patchPreview).toContain('+one');
    const out = patchesByRow(rows, changes([own(DIFF)]));
    expect(out.get('e2')).toEqual(rows[1]!.edits);
  });

  it('skips reads, commands, failed edits, and files without a diff', () => {
    const rows: DesktopActivityItem[] = [
      edit('read', ['src/a.ts'], { toolName: 'read_file', title: 'read_file' }),
      edit('cmd', ['src/a.ts'], { effect: 'process' }),
      edit('failed', ['src/a.ts'], { status: 'failed' }),
      edit('running', ['src/a.ts'], { status: 'running' }),
    ];
    const withDiff = { path: 'src/a.ts', status: 'M' as const, additions: 1, deletions: 1, patchPreview: DIFF };
    expect(patchesByRow(rows, changes([withDiff])).size).toBe(0);
    const noDiff = { path: 'src/b.ts', status: 'M' as const, additions: 0, deletions: 0 };
    expect(patchesByRow([edit('e', ['src/b.ts'])], changes([noDiff])).size).toBe(0);
    expect(patchesByRow([edit('e', ['src/a.ts'])], undefined).size).toBe(0);
  });
});

describe('patchBodyLines', () => {
  it('drops the git header and no-newline markers', () => {
    expect(patchBodyLines(DIFF).map((line) => [line.kind, line.text])).toEqual([
      ['hunk', '@@ -1,2 +1,2 @@'],
      ['ctx', ' keep'],
      ['del', '-old'],
      ['add', '+new'],
    ]);
  });
});
