/**
 * Build O(1) path → git kind maps for the explorer tree.
 * Folder roll-up marks every ancestor of a dirty file.
 */

import type { GitWorkingTreeFile } from '../../shared/git/workingTree.js';
import { gitStatusKind } from './DiffView.js';

export type ExplorerGitKind =
  | 'added'
  | 'deleted'
  | 'modified'
  | 'renamed'
  | 'copied'
  | 'conflict'
  | 'unknown';

export interface ExplorerGitDecorations {
  /** Exact path → status kind (files from porcelain). */
  byPath: ReadonlyMap<string, ExplorerGitKind>;
  /** Directory paths that contain at least one dirty descendant. */
  dirtyDirs: ReadonlySet<string>;
}

const EMPTY: ExplorerGitDecorations = {
  byPath: new Map(),
  dirtyDirs: new Set(),
};

function asKind(status: string): ExplorerGitKind {
  const kind = gitStatusKind(status);
  if (
    kind === 'added' ||
    kind === 'deleted' ||
    kind === 'modified' ||
    kind === 'renamed' ||
    kind === 'copied' ||
    kind === 'conflict'
  ) {
    return kind;
  }
  return 'unknown';
}

/** Prefer conflict / deleted over modified when the same path appears twice. */
function worse(a: ExplorerGitKind, b: ExplorerGitKind): ExplorerGitKind {
  const rank: Record<ExplorerGitKind, number> = {
    conflict: 5,
    deleted: 4,
    added: 3,
    renamed: 2,
    copied: 2,
    modified: 1,
    unknown: 0,
  };
  return rank[b] > rank[a] ? b : a;
}

/**
 * One pass over porcelain files → maps the virtual tree can read per row.
 * Empty / missing snapshots return shared empty maps (no alloc churn).
 */
export function buildExplorerGitDecorations(
  files: readonly GitWorkingTreeFile[] | undefined,
): ExplorerGitDecorations {
  if (!files || files.length === 0) return EMPTY;

  const byPath = new Map<string, ExplorerGitKind>();
  const dirtyDirs = new Set<string>();

  for (const file of files) {
    const path = file.path?.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!path) continue;
    const kind = asKind(file.status);
    const prev = byPath.get(path);
    byPath.set(path, prev ? worse(prev, kind) : kind);

    let slash = path.lastIndexOf('/');
    while (slash > 0) {
      dirtyDirs.add(path.slice(0, slash));
      slash = path.lastIndexOf('/', slash - 1);
    }
  }

  return { byPath, dirtyDirs };
}

/** Kind for a tree row: file status, else folder roll-up as modified. */
export function decorationFor(
  path: string,
  kind: 'file' | 'dir',
  decorations: ExplorerGitDecorations,
): ExplorerGitKind | undefined {
  const exact = decorations.byPath.get(path);
  if (exact) return exact;
  if (kind === 'dir' && decorations.dirtyDirs.has(path)) return 'modified';
  return undefined;
}

/** Single-letter badge matching VS Code SCM. */
export function decorationLetter(kind: ExplorerGitKind): string {
  switch (kind) {
    case 'added':
      return 'U';
    case 'deleted':
      return 'D';
    case 'renamed':
      return 'R';
    case 'copied':
      return 'C';
    case 'conflict':
      return '!';
    case 'modified':
      return 'M';
    default:
      return 'M';
  }
}
