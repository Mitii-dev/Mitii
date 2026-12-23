import { createRequire } from 'node:module';
import { mkdir, mkdtemp, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { runFullWorkspaceIndex } from './fullWorkspaceIndex.js';
import { INDEX_DB_FILE, INDEX_RUNTIME_FILE } from './indexArtifactPaths.js';
import { readIndexRuntimeMetadata } from './semanticIndex.js';
import { normalizeScopedPaths } from './scopedWorkspaceIndex.js';

const require = createRequire(import.meta.url);

type Db = {
  prepare(sql: string): { all(...args: unknown[]): unknown[] };
  close(): void;
};
const Database = require('better-sqlite3') as new (
  filename: string,
  options?: { readonly?: boolean; fileMustExist?: boolean },
) => Db;

async function setupWorkspace(prefix: string) {
  const root = await mkdtemp(join(tmpdir(), prefix));
  await mkdir(join(root, 'src'), { recursive: true });
  await writeFile(join(root, 'src', 'a.py'), 'def a():\n    return 1\n');
  await writeFile(join(root, 'src', 'b.py'), 'def b():\n    return 2\n');
  await writeFile(join(root, 'src', 'c.py'), 'def c():\n    return 3\n');
  const common = {
    mitiiDir: join(root, '.mitii'),
    workspaceRoot: root,
    workspaceId: 'scoped_workspace',
    maximumFiles: 100,
    openDatabase: ((
      filename: string,
      openOptions?: { readonly?: boolean; fileMustExist?: boolean },
    ) => new Database(filename, openOptions)) as never,
  };
  return { root, common };
}

function indexedTextPaths(mitiiDir: string): string[] {
  const db = new Database(join(mitiiDir, INDEX_DB_FILE), { readonly: true });
  try {
    return (
      db
        .prepare(
          'SELECT relative_path FROM text_index_documents ORDER BY relative_path',
        )
        .all() as Array<{ relative_path: string }>
    ).map((row) => row.relative_path);
  } finally {
    db.close();
  }
}

function indexedCodePaths(mitiiDir: string): string[] {
  const db = new Database(join(mitiiDir, INDEX_DB_FILE), { readonly: true });
  try {
    return (
      db.prepare('SELECT rel_path FROM files ORDER BY rel_path').all() as Array<{
        rel_path: string;
      }>
    ).map((row) => row.rel_path);
  } finally {
    db.close();
  }
}

describe('scoped workspace index', () => {
  it('scans only the requested paths and keeps workspace-wide metadata', async () => {
    const { root, common } = await setupWorkspace('mitii-scoped-');
    try {
      const full = await runFullWorkspaceIndex(common);
      expect(full.status).toBe('indexed');
      const before = readIndexRuntimeMetadata(
        join(common.mitiiDir, INDEX_RUNTIME_FILE),
      )!;

      await writeFile(join(root, 'src', 'a.py'), 'def a():\n    return 10\n');
      const scoped = await runFullWorkspaceIndex({
        ...common,
        filePaths: ['src/a.py'],
      });

      expect(scoped.status).toBe('indexed');
      expect(scoped.indexing.fileResults.map((file) => file.relativePath)).toEqual(
        ['src/a.py'],
      );
      expect(scoped.fileCount).toBe(full.fileCount);
      expect(scoped.graphArtifactPaths).toEqual(full.graphArtifactPaths);

      const after = readIndexRuntimeMetadata(
        join(common.mitiiDir, INDEX_RUNTIME_FILE),
      )!;
      expect(after.fileCount).toBe(before.fileCount);
      expect(after.snapshotFingerprint).toBe(before.snapshotFingerprint);
      expect(indexedTextPaths(common.mitiiDir)).toEqual([
        'src/a.py',
        'src/b.py',
        'src/c.py',
      ]);

      const next = await runFullWorkspaceIndex(common);
      expect(next.status).toBe('indexed');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('removes index rows for a deleted path', async () => {
    const { root, common } = await setupWorkspace('mitii-scoped-delete-');
    try {
      await runFullWorkspaceIndex(common);
      expect(indexedTextPaths(common.mitiiDir)).toContain('src/b.py');

      await unlink(join(root, 'src', 'b.py'));
      const scoped = await runFullWorkspaceIndex({
        ...common,
        filePaths: ['src/b.py'],
      });

      expect(scoped.status).toBe('indexed');
      expect(indexedTextPaths(common.mitiiDir)).toEqual(['src/a.py', 'src/c.py']);
      expect(indexedCodePaths(common.mitiiDir)).not.toContain('src/b.py');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('indexes a newly created file and skips an unchanged one', async () => {
    const { root, common } = await setupWorkspace('mitii-scoped-new-');
    try {
      await runFullWorkspaceIndex(common);
      await writeFile(join(root, 'src', 'd.py'), 'def d():\n    return 4\n');

      const scoped = await runFullWorkspaceIndex({
        ...common,
        filePaths: ['src/d.py', './src/c.py'],
      });

      expect(indexedTextPaths(common.mitiiDir)).toContain('src/d.py');
      const changed = new Map(
        scoped.indexing.fileResults.map((file) => [
          file.relativePath,
          file.textIndexChanged,
        ]),
      );
      expect(changed.get('src/d.py')).toBe(true);
      expect(changed.get('src/c.py')).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('falls back to a full scan when no previous index exists', async () => {
    const { root, common } = await setupWorkspace('mitii-scoped-cold-');
    try {
      const scoped = await runFullWorkspaceIndex({
        ...common,
        filePaths: ['src/a.py'],
      });
      expect(scoped.status).toBe('indexed');
      expect(scoped.fileCount).toBe(3);
      expect(Object.keys(scoped.graphArtifactPaths).length).toBeGreaterThan(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('normalizes scoped paths and drops paths outside the workspace', () => {
    expect(
      normalizeScopedPaths(['./src/a.ts', 'src\\b.ts', '../x', '/abs', 'src/a.ts', '']),
    ).toEqual(['src/a.ts', 'src/b.ts']);
  });
});
