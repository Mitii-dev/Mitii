import { mkdtempSync, mkdirSync, rmSync, symlinkSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { withResolvedAliases } from './resolvePathAliases.js';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('withResolvedAliases', () => {
  it('adds the resolved path behind a symlink and keeps the written one', () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'alias-')));
    roots.push(root);
    mkdirSync(join(root, 'real'));
    symlinkSync(join(root, 'real'), join(root, 'link'));
    expect(withResolvedAliases([join(root, 'link')])).toEqual([
      join(root, 'link'),
      join(root, 'real'),
    ]);
  });

  it('keeps missing paths as written and drops duplicates', () => {
    expect(withResolvedAliases(['/definitely/not/here', '/definitely/not/here'])).toEqual([
      '/definitely/not/here',
    ]);
  });
});
