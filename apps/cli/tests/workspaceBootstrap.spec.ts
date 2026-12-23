import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  ensureAgentsMarkdown,
  ensureMitiiGitignore,
  ensureMitiiWorkspace,
} from '../src/workspaceBootstrap.js';

describe('workspaceBootstrap', () => {
  it('creates .mitii layout and modes catalog', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mitii-boot-'));
    try {
      const result = ensureMitiiWorkspace(dir);
      expect(result.mitiiDir).toBe(join(dir, '.mitii'));
      expect(result.createdDirs.length).toBeGreaterThan(0);
      expect(result.modesCatalog.path).toContain('.mitii');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('appends Mitii gitignore patterns once', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mitii-gi-'));
    try {
      writeFileSync(join(dir, '.gitignore'), 'node_modules/\n', 'utf8');
      const first = ensureMitiiGitignore(dir);
      expect(first.added).toEqual(['.mitii/', '.env', '.env.local']);
      const text = readFileSync(join(dir, '.gitignore'), 'utf8');
      expect(text).toMatch(/# Mitii/);
      expect(text).toMatch(/\.mitii\//);
      const second = ensureMitiiGitignore(dir);
      expect(second.added).toEqual([]);
      expect(second.skipped.length).toBe(3);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not write tsconfig.json during workspace init', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mitii-tsconfig-'));
    try {
      writeFileSync(join(dir, 'tsconfig.json'), '{"strict":true}\n', 'utf8');
      ensureMitiiWorkspace(dir);
      expect(readFileSync(join(dir, 'tsconfig.json'), 'utf8')).toBe('{"strict":true}\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not create tsconfig.json when the workspace has none', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mitii-tsconfig-missing-'));
    try {
      ensureMitiiWorkspace(dir);
      expect(existsSync(join(dir, 'tsconfig.json'))).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('creates AGENTS.md only when missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mitii-agents-'));
    try {
      const created = ensureAgentsMarkdown(dir);
      expect(created.created).toBe(true);
      expect(readFileSync(created.path, 'utf8')).toMatch(/Project brief/);
      const again = ensureAgentsMarkdown(dir);
      expect(again.created).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
