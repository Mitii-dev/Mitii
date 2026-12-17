import { describe, expect, it } from 'vitest';

import {
  buildExplorerGitDecorations,
  decorationFor,
  decorationLetter,
} from '../src/renderer/explorer/gitDecorations.js';
import { fileIconKind } from '../src/renderer/explorer/fileIcon.js';

describe('buildExplorerGitDecorations', () => {
  it('maps files and rolls status into ancestor folders', () => {
    const dec = buildExplorerGitDecorations([
      { path: 'src/a.ts', status: ' M' },
      { path: 'src/b.ts', status: '??' },
      { path: 'gone.ts', status: ' D' },
    ] as Array<{ path: string; status: string }>);

    expect(decorationFor('src/a.ts', 'file', dec)).toBe('modified');
    expect(decorationFor('src/b.ts', 'file', dec)).toBe('added');
    expect(decorationFor('gone.ts', 'file', dec)).toBe('deleted');
    expect(decorationFor('src', 'dir', dec)).toBe('modified');
    expect(decorationFor('lib', 'dir', dec)).toBeUndefined();
    expect(decorationLetter('added')).toBe('U');
    expect(decorationLetter('modified')).toBe('M');
  });

  it('returns shared empty maps for an empty snapshot', () => {
    const a = buildExplorerGitDecorations([]);
    const b = buildExplorerGitDecorations(undefined);
    expect(a.byPath.size).toBe(0);
    expect(b.dirtyDirs.size).toBe(0);
  });
});

describe('fileIconKind', () => {
  it('maps extensions and special names', () => {
    expect(fileIconKind('App.tsx')).toBe('ts');
    expect(fileIconKind('util.spec.ts')).toBe('test');
    expect(fileIconKind('package-lock.json')).toBe('lock');
    expect(fileIconKind('Dockerfile')).toBe('docker');
    expect(fileIconKind('README.md')).toBe('md');
    expect(fileIconKind('notes.txt')).toBe('default');
  });
});
