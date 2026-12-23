import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createIndexPathFilter } from './createIndexPathFilter.js';

describe('createIndexPathFilter', () => {
  it('drops gitignored, default-ignored and secret paths', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mitii-index-filter-'));
    try {
      await mkdir(join(root, 'src'), { recursive: true });
      await writeFile(join(root, '.gitignore'), '.workspaces/\n.generated/\nreports/\n');

      const filter = createIndexPathFilter(root);
      const kept = await filter([
        'src/app.ts',
        './src/util.ts',
        '.workspaces/run-1/src/app.ts',
        '.generated/out.json',
        'reports/latest.json',
        'node_modules/pkg/index.js',
        '.env',
        '.',
        '../outside.ts',
        'src/app.ts',
      ]);

      expect(kept).toEqual(['src/app.ts', 'src/util.ts']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps deleted paths so scoped indexing can remove them', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mitii-index-filter-del-'));
    try {
      const filter = createIndexPathFilter(root);
      expect(await filter(['src/removed.ts'])).toEqual(['src/removed.ts']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('maps absolute paths inside the workspace and drops outside ones', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mitii-index-filter-abs-'));
    try {
      const filter = createIndexPathFilter(root);
      expect(
        await filter([join(root, 'src', 'a.ts'), join(tmpdir(), 'elsewhere.ts')]),
      ).toEqual(['src/a.ts']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
