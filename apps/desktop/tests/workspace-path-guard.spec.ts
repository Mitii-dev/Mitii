import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  assertInsideWorkspace,
  clearWorkspaceRootCache,
  toWorkspaceRelativePath,
} from '../src/engine/explorer/workspacePathGuard.js';
import {
  LIST_DIR_SOFT_MAX,
  listWorkspaceDir,
  listWorkspaceDirTruncated,
  readWorkspaceFile,
} from '../src/engine/explorer/workspaceFs.js';

describe('assertInsideWorkspace', () => {
  let root = '';

  afterEach(() => {
    clearWorkspaceRootCache();
    if (root) rmSync(root, { recursive: true, force: true });
    root = '';
  });

  it('accepts paths under the workspace and rejects escapes', () => {
    root = mkdtempSync(join(tmpdir(), 'mitii-ws-'));
    writeFileSync(join(root, 'a.ts'), 'x');
    expect(assertInsideWorkspace(root, join(root, 'a.ts'))).toContain('a.ts');
    expect(() =>
      assertInsideWorkspace(root, join(root, '..', 'outside.ts')),
    ).toThrow('path_outside_workspace');
  });

  it('rejects a symlink that points outside the workspace', () => {
    root = mkdtempSync(join(tmpdir(), 'mitii-ws-'));
    const outside = mkdtempSync(join(tmpdir(), 'mitii-out-'));
    writeFileSync(join(outside, 'secret.txt'), 'nope');
    symlinkSync(join(outside, 'secret.txt'), join(root, 'leak.txt'));
    expect(() =>
      assertInsideWorkspace(root, join(root, 'leak.txt')),
    ).toThrow('path_outside_workspace');
    rmSync(outside, { recursive: true, force: true });
  });

  it('allows creating a new file under an existing safe parent', () => {
    root = mkdtempSync(join(tmpdir(), 'mitii-ws-'));
    mkdirSync(join(root, 'src'));
    expect(assertInsideWorkspace(root, join(root, 'src', 'new.ts'))).toContain(
      'new.ts',
    );
  });

  it('allows the .mitii sidecar symlink and keeps its workspace-relative path', async () => {
    root = mkdtempSync(join(tmpdir(), 'mitii-ws-'));
    const sidecar = mkdtempSync(join(tmpdir(), 'mitii-sidecar-'));
    mkdirSync(join(sidecar, 'plans'));
    writeFileSync(join(sidecar, 'plans', 'run.md'), '# Plan ready\n');
    symlinkSync(sidecar, join(root, '.mitii'), 'dir');

    expect(
      assertInsideWorkspace(root, join(root, '.mitii', 'plans', 'run.md')),
    ).toContain('run.md');
    expect(
      toWorkspaceRelativePath(root, join(sidecar, 'plans', 'run.md')),
    ).toBe('.mitii/plans/run.md');

    const file = await readWorkspaceFile(root, '.mitii/plans/run.md');
    expect(file.path).toBe('.mitii/plans/run.md');
    expect(file.content).toContain('Plan ready');
    rmSync(sidecar, { recursive: true, force: true });
  });
});

describe('listWorkspaceDir soft max', () => {
  let root = '';

  afterEach(() => {
    clearWorkspaceRootCache();
    if (root) rmSync(root, { recursive: true, force: true });
    root = '';
  });

  it('returns every entry under the soft max and reports truncation', async () => {
    root = mkdtempSync(join(tmpdir(), 'mitii-ws-'));
    for (let i = 0; i < 12; i += 1) {
      writeFileSync(join(root, `f${i}.ts`), 'x');
    }
    const entries = await listWorkspaceDir(root, '');
    expect(entries).toHaveLength(12);
    expect(listWorkspaceDirTruncated(entries.length)).toBe(false);
  });

  it('exposes the soft max constant used by the route', () => {
    expect(LIST_DIR_SOFT_MAX).toBe(2000);
    expect(listWorkspaceDirTruncated(2000)).toBe(true);
    expect(listWorkspaceDirTruncated(1999)).toBe(false);
  });

  it('skips outside-pointing symlinks when listing', async () => {
    root = mkdtempSync(join(tmpdir(), 'mitii-ws-'));
    writeFileSync(join(root, 'ok.ts'), 'x');
    const outside = mkdtempSync(join(tmpdir(), 'mitii-out-'));
    writeFileSync(join(outside, 'secret.txt'), 'nope');
    symlinkSync(join(outside, 'secret.txt'), join(root, 'leak.txt'));
    const entries = await listWorkspaceDir(root, '');
    expect(entries.map((e) => e.name).sort()).toEqual(['ok.ts']);
    rmSync(outside, { recursive: true, force: true });
  });

  it('lists the .mitii sidecar directory and its plan files', async () => {
    root = mkdtempSync(join(tmpdir(), 'mitii-ws-'));
    writeFileSync(join(root, 'ok.ts'), 'x');
    const sidecar = mkdtempSync(join(tmpdir(), 'mitii-sidecar-'));
    mkdirSync(join(sidecar, 'plans'));
    writeFileSync(join(sidecar, 'plans', 'run.md'), '# Plan ready\n');
    symlinkSync(sidecar, join(root, '.mitii'), 'dir');

    const rootEntries = await listWorkspaceDir(root, '');
    expect(rootEntries).toEqual(
      expect.arrayContaining([
        { name: '.mitii', path: '.mitii', kind: 'dir' },
        { name: 'ok.ts', path: 'ok.ts', kind: 'file' },
      ]),
    );

    const planEntries = await listWorkspaceDir(root, '.mitii/plans');
    expect(planEntries).toEqual([
      { name: 'run.md', path: '.mitii/plans/run.md', kind: 'file' },
    ]);
    rmSync(sidecar, { recursive: true, force: true });
  });
});
