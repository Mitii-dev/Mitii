/**
 * Debounced FS-change → scoped workspace index (Desktop incremental path).
 * Uses shared `@mitii/host` coalescer + Desktop reindexWorkspace.
 */

import { join } from 'node:path';

import {
  createDebouncedIncrementalIndexTrigger,
  createIndexPathFilter,
  type SemanticIndexSettings,
  type WorkspaceChangeEvent,
  type WorkspaceChangePort,
} from '@mitii/host';

import { reindexWorkspace } from '../index-status.js';
import {
  appendDesktopLog,
  errorMessage,
  resolveLogsDir,
} from '../../shared/project-logs.js';

export interface IncrementalIndexController {
  /** Queue workspace-relative paths (ignored/gitignored paths are dropped). */
  notify: (relativePaths: readonly string[]) => void;
  /** Paths changed on disk but not yet reflected in the index. */
  getDirtyPaths: () => string[];
  dispose: () => void;
}

export function startIncrementalWorkspaceIndex(options: {
  workspaceRoot: string;
  watcher: WorkspaceChangePort;
  resolveSemanticIndex: () => SemanticIndexSettings | undefined;
  resolveMaximumFiles?: () => number | undefined;
  resolveConcurrency?: () => number | undefined;
  onProgress?: Parameters<typeof reindexWorkspace>[0]['onProgress'];
}): IncrementalIndexController {
  const trigger = createDebouncedIncrementalIndexTrigger({
    workspaceRoot: options.workspaceRoot,
    // Returning the status lets the trigger re-queue deferred/locked paths.
    onFlush: async (filePaths) =>
      reindexWorkspace({
        workspaceRoot: options.workspaceRoot,
        filePaths: [...filePaths],
        force: false,
        preempt: false,
        maximumFiles: options.resolveMaximumFiles?.(),
        concurrency: options.resolveConcurrency?.(),
        semanticIndex: options.resolveSemanticIndex(),
        onProgress: options.onProgress,
      }),
    onError: (error, filePaths) => {
      const message = errorMessage(error);
      if (!/already running|index\.lock|IndexLocked/i.test(message)) {
        appendDesktopLog(
          resolveLogsDir(undefined, process.env) ??
            join(options.workspaceRoot, '.mitii', 'logs'),
          'indexing',
          `incremental_failed ${message}`,
          {
            level: 'error',
            mirrorRuns: true,
            extra: { pathCount: filePaths.length },
          },
        );
      }
    },
  });

  const filterIndexable = createIndexPathFilter(options.workspaceRoot);
  let disposed = false;
  const notifyIndexable = (paths: readonly string[]): void => {
    void filterIndexable(paths)
      .then((indexable) => {
        if (!disposed && indexable.length > 0) trigger.notify(indexable);
      })
      .catch(() => undefined);
  };

  const unsubscribe = options.watcher.subscribe(
    (event: WorkspaceChangeEvent) => {
      notifyIndexable(event.paths);
    },
  );

  return {
    notify: notifyIndexable,
    getDirtyPaths: () => [...trigger.getDirtyPaths()],
    dispose() {
      disposed = true;
      unsubscribe();
      trigger.dispose();
    },
  };
}
