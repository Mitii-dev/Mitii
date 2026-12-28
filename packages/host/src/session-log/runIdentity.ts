import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';

import { z } from 'zod';

/**
 * Which model and which engine build produced a session log. Written on
 * `run_start` so a log can be compared with another run without guessing.
 * Never carries credentials: the provider endpoint is reduced to its host.
 */
export const sessionRunIdentitySchema = z
  .object({
    model: z.string().min(1).max(200).optional(),
    provider: z.string().min(1).max(80).optional(),
    providerHost: z.string().min(1).max(253).optional(),
    engineVersion: z.string().min(1).max(64).optional(),
    engineCommit: z.string().regex(/^[0-9a-f]{7,40}$/).optional(),
    engineDirty: z.boolean().optional(),
  })
  .strict();

export type SessionRunIdentity = z.infer<typeof sessionRunIdentitySchema>;

/** Host (and port) of a provider base URL; drops credentials, path and query. */
export function providerHostFromBaseUrl(
  baseUrl: string | undefined,
): string | undefined {
  const trimmed = baseUrl?.trim();
  if (!trimmed) return undefined;
  try {
    const host = new URL(trimmed).host;
    return host.length > 0 ? host : undefined;
  } catch {
    return undefined;
  }
}

export interface EngineCommit {
  engineCommit?: string;
  engineDirty?: boolean;
}

const MAX_PARENT_WALK = 32;
const commitCache = new Map<string, EngineCommit>();

/**
 * Commit of the source checkout a host build runs from, found by walking up
 * from `startDir` to a `.git` entry. Packaged installs have none and get `{}`.
 * `engineDirty` reports tracked changes only; untracked notes don't count.
 */
export function resolveEngineCommit(
  startDir: string,
  options: { checkDirty?: boolean } = {},
): EngineCommit {
  const key = `${resolve(startDir)}|${options.checkDirty !== false}`;
  const cached = commitCache.get(key);
  if (cached) return cached;
  const found = readEngineCommit(resolve(startDir), options.checkDirty !== false);
  commitCache.set(key, found);
  return found;
}

function readEngineCommit(startDir: string, checkDirty: boolean): EngineCommit {
  const checkout = findCheckout(startDir);
  if (!checkout) return {};
  const commit = readHeadCommit(checkout.gitDir);
  if (!commit) return {};
  const short = commit.slice(0, 12);
  if (!checkDirty) return { engineCommit: short };
  const dirty = readDirty(checkout.workTree);
  return dirty === undefined
    ? { engineCommit: short }
    : { engineCommit: short, engineDirty: dirty };
}

function findCheckout(
  startDir: string,
): { workTree: string; gitDir: string } | undefined {
  let cursor = startDir;
  for (let depth = 0; depth < MAX_PARENT_WALK; depth += 1) {
    const dotGit = join(cursor, '.git');
    if (existsSync(dotGit)) {
      const gitDir = resolveGitDir(cursor, dotGit);
      return gitDir ? { workTree: cursor, gitDir } : undefined;
    }
    const parent = dirname(cursor);
    if (parent === cursor) return undefined;
    cursor = parent;
  }
  return undefined;
}

function resolveGitDir(workTree: string, dotGit: string): string | undefined {
  try {
    if (statSync(dotGit).isDirectory()) return dotGit;
    const pointer = /^gitdir:\s*(.+)\s*$/m.exec(readFileSync(dotGit, 'utf8'));
    if (!pointer?.[1]) return undefined;
    return isAbsolute(pointer[1]) ? pointer[1] : resolve(workTree, pointer[1]);
  } catch {
    return undefined;
  }
}

function readHeadCommit(gitDir: string): string | undefined {
  try {
    const head = readFileSync(join(gitDir, 'HEAD'), 'utf8').trim();
    const ref = /^ref:\s*(.+)$/.exec(head)?.[1];
    if (!ref) return asCommit(head);
    for (const dir of [gitDir, readCommonDir(gitDir)]) {
      if (!dir) continue;
      const refFile = join(dir, ref);
      if (existsSync(refFile)) return asCommit(readFileSync(refFile, 'utf8').trim());
      const packed = readPackedRef(join(dir, 'packed-refs'), ref);
      if (packed) return packed;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function readCommonDir(gitDir: string): string | undefined {
  try {
    const common = readFileSync(join(gitDir, 'commondir'), 'utf8').trim();
    return isAbsolute(common) ? common : resolve(gitDir, common);
  } catch {
    return undefined;
  }
}

function readPackedRef(packedRefs: string, ref: string): string | undefined {
  if (!existsSync(packedRefs)) return undefined;
  for (const line of readFileSync(packedRefs, 'utf8').split('\n')) {
    const [sha, name] = line.trim().split(' ');
    if (name === ref) return asCommit(sha ?? '');
  }
  return undefined;
}

function asCommit(value: string): string | undefined {
  return /^[0-9a-f]{40}$/.test(value) ? value : undefined;
}

function readDirty(workTree: string): boolean | undefined {
  try {
    const out = execFileSync(
      'git',
      ['-C', workTree, 'status', '--porcelain', '--untracked-files=no'],
      { encoding: 'utf8', timeout: 3_000, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    return out.trim().length > 0;
  } catch {
    return undefined;
  }
}
