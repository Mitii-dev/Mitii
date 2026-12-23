import { existsSync } from 'node:fs';

import type { WorkspaceIndexRuntime, WorkspaceSnapshot } from '@mitii/v8';

import type { IndexRuntimeMetadata } from './semanticIndex.js';

/**
 * Scoped (incremental) refresh plan. A scoped run scans only the named paths,
 * so anything describing the whole workspace — file count, snapshot
 * fingerprint, catalog/graph/map — is carried over from the previous full
 * index instead of being recomputed from the partial snapshot. The next full
 * index sees a different fingerprint and rebuilds those artifacts.
 */
export interface ScopedIndexPlan {
  relativePaths: string[];
  previous: IndexRuntimeMetadata;
}

export interface WorkspaceSummaryFields {
  snapshotFingerprint: string | undefined;
  fileCount: number;
  truncated: boolean;
}

export interface GraphMapFields {
  catalogRevisionByRoot: Record<string, string>;
  graphRevisionByRoot: Record<string, string>;
  mapRevisionByRoot: Record<string, string>;
  graphArtifactPaths: Record<string, string>;
  mapArtifactPaths: Record<string, string>;
}

export function normalizeScopedPaths(paths: readonly string[]): string[] {
  const normalized = new Set<string>();
  for (const raw of paths) {
    const path = raw
      .replace(/\\/g, '/')
      .replace(/^\.\/+/, '')
      .replace(/\/+$/, '');
    if (!path || path === '.' || path.startsWith('/') || path.startsWith('../')) {
      continue;
    }
    if (/^[A-Za-z]:\//.test(path)) continue;
    normalized.add(path);
  }
  return [...normalized].sort();
}

function hasReusableArtifacts(metadata: IndexRuntimeMetadata): boolean {
  const graphPaths = Object.values(metadata.graphArtifactPaths ?? {});
  const mapPaths = Object.values(metadata.mapArtifactPaths ?? {});
  return (
    graphPaths.length > 0 &&
    mapPaths.length > 0 &&
    [...graphPaths, ...mapPaths].every((path) => existsSync(path))
  );
}

/**
 * Returns a plan only when a previous full index exists to carry the
 * workspace-wide fields from; otherwise callers fall back to a full scan.
 */
export function planScopedIndex(options: {
  filePaths?: readonly string[];
  previousMetadata: IndexRuntimeMetadata | undefined;
  force: boolean;
  formatMismatch: boolean;
  workspaceId: string;
}): ScopedIndexPlan | undefined {
  if (!options.filePaths?.length) return undefined;
  const previous = options.previousMetadata;
  if (
    !previous ||
    options.force ||
    options.formatMismatch ||
    previous.workspaceId !== options.workspaceId ||
    previous.fileCount === undefined ||
    !hasReusableArtifacts(previous)
  ) {
    return undefined;
  }
  const relativePaths = normalizeScopedPaths(options.filePaths);
  if (relativePaths.length === 0) return undefined;
  return { relativePaths, previous };
}

export function workspaceSummaryFields(
  plan: ScopedIndexPlan | undefined,
  snapshot: WorkspaceSnapshot,
  fingerprint: () => string,
): WorkspaceSummaryFields {
  if (plan) {
    return {
      snapshotFingerprint: plan.previous.snapshotFingerprint,
      fileCount: plan.previous.fileCount ?? snapshot.statistics.files,
      truncated: plan.previous.truncated ?? false,
    };
  }
  return {
    snapshotFingerprint: fingerprint(),
    fileCount: snapshot.statistics.files,
    truncated: snapshot.status !== 'complete',
  };
}

export function reusedGraphMapFields(
  previous: IndexRuntimeMetadata,
): GraphMapFields {
  return {
    catalogRevisionByRoot: { ...(previous.catalogRevisionByRoot ?? {}) },
    graphRevisionByRoot: { ...(previous.graphRevisionByRoot ?? {}) },
    mapRevisionByRoot: { ...(previous.mapRevisionByRoot ?? {}) },
    graphArtifactPaths: { ...(previous.graphArtifactPaths ?? {}) },
    mapArtifactPaths: { ...(previous.mapArtifactPaths ?? {}) },
  };
}

/** Requested paths the scoped scan did not find (deleted or now ignored). */
export function missingScopedPaths(
  plan: ScopedIndexPlan,
  snapshot: WorkspaceSnapshot,
): string[] {
  const present = new Set(
    snapshot.entries
      .filter((entry) => entry.kind === 'file')
      .map((entry) => entry.relativePath),
  );
  return plan.relativePaths.filter((path) => !present.has(path));
}

export async function removeMissingScopedFiles(options: {
  runtime: Pick<WorkspaceIndexRuntime, 'removeIndexedFiles'>;
  plan: ScopedIndexPlan;
  snapshot: WorkspaceSnapshot;
  workspaceId: string;
  changedAt: number;
}): Promise<string[]> {
  const missing = missingScopedPaths(options.plan, options.snapshot);
  if (missing.length === 0) return [];
  const removed: string[] = [];
  for (const root of options.snapshot.roots) {
    if (root.kind === 'unavailable') continue;
    const result = await options.runtime.removeIndexedFiles({
      workspace: options.workspaceId,
      rootId: root.id,
      relativePaths: missing,
      workspaceSnapshotId: options.snapshot.snapshotId,
      changedAt: options.changedAt,
    });
    removed.push(...result.removedRelativePaths);
  }
  return removed;
}
