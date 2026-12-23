import { isAbsolute, join, relative, resolve } from 'node:path';

import {
  NodeFileSystemAdapter,
  WorkspaceIgnorePolicy,
  isSecurityConcern,
} from '@mitii/v8';

export type IndexPathFilter = (
  relativePaths: readonly string[],
) => Promise<string[]>;

function toWorkspaceRelative(root: string, raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const candidate = isAbsolute(trimmed) ? relative(root, trimmed) : trimmed;
  if (isAbsolute(candidate)) return undefined;
  return candidate.replace(/\\/g, '/').replace(/^\.\/+/, '');
}

/**
 * Keep only changed paths the indexer would scan: the same ignore policy as the
 * workspace scanner (default ignored directories, `.gitignore` and other ignore
 * files, security filters). Watcher noise from build output, run workspaces or
 * reports therefore never schedules a scoped re-index.
 */
export function createIndexPathFilter(workspaceRoot: string): IndexPathFilter {
  const root = resolve(workspaceRoot);
  const policy = new WorkspaceIgnorePolicy({
    fileSystem: new NodeFileSystemAdapter(),
  });

  const isIgnored = (
    relativePath: string,
    kind: 'file' | 'directory',
  ): Promise<boolean> =>
    policy.shouldIgnoreAsync({
      root,
      path: join(root, relativePath),
      relativePath,
      kind,
      depth: relativePath.split('/').length,
    });

  return async (relativePaths) => {
    const kept: string[] = [];
    // Directory rules (e.g. `reports/`) only match the directory itself, so
    // ancestors are checked like the scanner prunes them during its walk.
    const directoryIgnored = new Map<string, Promise<boolean>>();
    const ancestorIgnored = async (relativePath: string): Promise<boolean> => {
      const parts = relativePath.split('/');
      for (let index = 1; index < parts.length; index += 1) {
        const directory = parts.slice(0, index).join('/');
        let decision = directoryIgnored.get(directory);
        if (!decision) {
          decision = isIgnored(directory, 'directory');
          directoryIgnored.set(directory, decision);
        }
        if (await decision) return true;
      }
      return false;
    };

    for (const raw of new Set(relativePaths)) {
      const relativePath = toWorkspaceRelative(root, raw);
      if (
        relativePath === undefined ||
        !relativePath ||
        relativePath === '.' ||
        relativePath.startsWith('../') ||
        isSecurityConcern(relativePath)
      ) {
        continue;
      }
      if (await ancestorIgnored(relativePath)) continue;
      if (!(await isIgnored(relativePath, 'file'))) kept.push(relativePath);
    }
    return kept;
  };
}
