import { createRequire } from 'node:module';
import { mkdir, mkdtemp, rm, unlink, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { runFullWorkspaceIndex } from '../indexing/fullWorkspaceIndex.js';
import { CompositeWorkspaceTextSearchAdapter } from './CompositeWorkspaceTextSearchAdapter.js';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3') as new (
  filename: string,
  options?: { readonly?: boolean; fileMustExist?: boolean },
) => unknown;
const openDatabase = ((
  filename: string,
  openOptions?: { readonly?: boolean; fileMustExist?: boolean },
) => new Database(filename, openOptions)) as never;

async function indexedWorkspace() {
  const root = await mkdtemp(join(tmpdir(), 'mitii-fts-fresh-'));
  await mkdir(join(root, 'src'), { recursive: true });
  const file = join(root, 'src', 'app.py');
  await writeFile(file, 'def uniquetokenzeta():\n    return 1\n');
  const past = new Date(Date.now() - 60_000);
  await utimes(file, past, past);
  await runFullWorkspaceIndex({
    mitiiDir: join(root, '.mitii'),
    workspaceRoot: root,
    workspaceId: 'fts_fresh',
    maximumFiles: 50,
    openDatabase,
  });
  const primary = {
    search: vi.fn(async () => ({
      matches: [{ path: 'src/app.py', line: 1, text: 'live' }],
      truncated: false,
      backend: 'ripgrep' as const,
    })),
  };
  const adapter = new CompositeWorkspaceTextSearchAdapter(primary, {
    openDatabase,
  });
  const request = {
    workspaceRoot: root,
    searchRoot: root,
    searchRootRelative: '.',
    query: 'uniquetokenzeta',
    mode: 'literal' as const,
    caseSensitive: false,
    maxMatches: 20,
    pathScopes: ['.'],
  };
  return { root, file, primary, adapter, request };
}

describe('CompositeWorkspaceTextSearchAdapter freshness', () => {
  it('serves FTS hits while the indexed file is unchanged', async () => {
    const { root, primary, adapter, request } = await indexedWorkspace();
    try {
      const result = await adapter.search(request);
      expect(result.backend).toBe('fts');
      expect(result.matches[0]?.path).toBe('src/app.py');
      expect(primary.search).not.toHaveBeenCalled();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('falls back to live search when a hit file changed after indexing', async () => {
    const { root, file, primary, adapter, request } = await indexedWorkspace();
    try {
      await writeFile(file, 'def renamed():\n    return 2\n');
      const future = new Date(Date.now() + 60_000);
      await utimes(file, future, future);

      const result = await adapter.search(request);
      expect(result.backend).toBe('ripgrep');
      expect(primary.search).toHaveBeenCalledTimes(1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('falls back to live search when a hit file was deleted', async () => {
    const { root, file, primary, adapter, request } = await indexedWorkspace();
    try {
      await unlink(file);
      const result = await adapter.search(request);
      expect(result.backend).toBe('ripgrep');
      expect(primary.search).toHaveBeenCalledTimes(1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
