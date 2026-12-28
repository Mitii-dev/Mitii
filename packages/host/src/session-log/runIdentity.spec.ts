import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  openSessionLog,
  providerHostFromBaseUrl,
  resolveEngineCommit,
  sessionRunIdentitySchema,
} from './index.js';

const SHA = 'a60fda28c0ffee1234567890abcdef1234567890';
const OTHER_SHA = 'e4a060cdbeefcafe1234567890abcdef12345678';

describe('session run identity', () => {
  const dirs: string[] = [];
  const temp = (prefix: string): string => {
    const dir = mkdtempSync(join(tmpdir(), prefix));
    dirs.push(dir);
    return dir;
  };

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('reduces a provider base URL to its host, dropping credentials and path', () => {
    expect(providerHostFromBaseUrl('https://user:secret@api.example.com/v1?key=abc')).toBe(
      'api.example.com',
    );
    expect(providerHostFromBaseUrl('http://192.168.1.20:11434/v1')).toBe('192.168.1.20:11434');
    expect(providerHostFromBaseUrl('not a url')).toBeUndefined();
    expect(providerHostFromBaseUrl('  ')).toBeUndefined();
    expect(providerHostFromBaseUrl(undefined)).toBeUndefined();
  });

  it('reads the commit of a checkout from a loose ref, walking up from a build folder', () => {
    const root = temp('mitii-identity-loose-');
    mkdirSync(join(root, '.git', 'refs', 'heads'), { recursive: true });
    writeFileSync(join(root, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    writeFileSync(join(root, '.git', 'refs', 'heads', 'main'), `${SHA}\n`);
    const buildDir = join(root, 'apps', 'cli', 'dist');
    mkdirSync(buildDir, { recursive: true });

    expect(resolveEngineCommit(buildDir, { checkDirty: false })).toEqual({
      engineCommit: SHA.slice(0, 12),
    });
  });

  it('reads packed refs, detached heads and worktree pointers', () => {
    const packed = temp('mitii-identity-packed-');
    mkdirSync(join(packed, '.git'), { recursive: true });
    writeFileSync(join(packed, '.git', 'HEAD'), 'ref: refs/heads/main\n');
    writeFileSync(join(packed, '.git', 'packed-refs'), `# pack\n${SHA} refs/heads/main\n`);
    expect(resolveEngineCommit(packed, { checkDirty: false }).engineCommit).toBe(
      SHA.slice(0, 12),
    );

    const detached = temp('mitii-identity-detached-');
    mkdirSync(join(detached, '.git'), { recursive: true });
    writeFileSync(join(detached, '.git', 'HEAD'), `${OTHER_SHA}\n`);
    expect(resolveEngineCommit(detached, { checkDirty: false }).engineCommit).toBe(
      OTHER_SHA.slice(0, 12),
    );

    const worktree = temp('mitii-identity-worktree-');
    const gitDir = join(packed, '.git', 'worktrees', 'wt');
    mkdirSync(gitDir, { recursive: true });
    writeFileSync(join(gitDir, 'HEAD'), 'ref: refs/heads/main\n');
    writeFileSync(join(gitDir, 'commondir'), '../..\n');
    writeFileSync(join(worktree, '.git'), `gitdir: ${gitDir}\n`);
    expect(resolveEngineCommit(worktree, { checkDirty: false }).engineCommit).toBe(
      SHA.slice(0, 12),
    );
  });

  it('returns nothing outside a checkout', () => {
    expect(resolveEngineCommit(temp('mitii-identity-none-'), { checkDirty: false })).toEqual({});
  });

  it('writes model and build on run_start and drops invalid or unknown fields', () => {
    const root = temp('mitii-identity-log-');
    const writer = openSessionLog(root, {
      at: '2026-12-27T00:00:00.000Z',
      prompt: 'fix it',
      runId: 'run-1',
      identity: {
        model: 'qwen4-35b-a3b',
        provider: 'openai-compatible',
        providerHost: '192.168.1.20:11434',
        engineVersion: '2.12.24',
        engineCommit: 'not-a-sha',
        engineDirty: true,
        ...({ apiKey: 'sk-secret' } as object),
      },
    });
    expect(writer).toBeDefined();
    const start = JSON.parse(readFileSync(writer!.path, 'utf8').split('\n')[0]!) as Record<
      string,
      unknown
    >;
    expect(start).toMatchObject({
      kind: 'run_start',
      model: 'qwen4-35b-a3b',
      provider: 'openai-compatible',
      providerHost: '192.168.1.20:11434',
      engineVersion: '2.12.24',
      engineDirty: true,
    });
    expect(start).not.toHaveProperty('engineCommit');
    expect(start).not.toHaveProperty('apiKey');
    expect(JSON.stringify(start)).not.toContain('sk-secret');
  });

  it('schema rejects unknown keys and malformed commits', () => {
    expect(sessionRunIdentitySchema.safeParse({ apiKey: 'x' }).success).toBe(false);
    expect(sessionRunIdentitySchema.safeParse({ engineCommit: 'XYZ' }).success).toBe(false);
    expect(
      sessionRunIdentitySchema.safeParse({ model: 'm', engineCommit: SHA.slice(0, 12) }).success,
    ).toBe(true);
  });
});
