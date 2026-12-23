/**
 * Shared debounced path coalescer for host incremental indexing.
 * Desktop / VS Code feed file paths; one flush runs the host-supplied indexer.
 *
 * Paths are never dropped: a flush the indexer skips, defers, or fails is
 * re-queued with backoff, and paths beyond one batch stay queued for the
 * next flush. Until a path is indexed it is reported by `getDirtyPaths()` so
 * readers can treat index hits for it as stale.
 */

import { join } from "node:path";

import { isIndexLockHeld } from "./indexLock.js";

export const INCREMENTAL_INDEX_DEBOUNCE_MS = 750;
export const INCREMENTAL_INDEX_MAX_PATHS_PER_FLUSH = 400;
/** Upper bound for the retry delay after a skipped or failed flush. */
export const INCREMENTAL_INDEX_MAX_RETRY_MS = 5_000;

/**
 * Indexer outcomes that mean the paths were NOT indexed and must be retried.
 * Any other status (or no status) counts as done.
 */
export const INCREMENTAL_INDEX_RETRY_STATUSES = [
  "skipped",
  "deferred",
  "locked",
  "cancelled",
] as const;

export interface IncrementalIndexFlushOutcome {
  status?: string;
}

export interface DebouncedIncrementalIndexTrigger {
  /** Queue relative workspace paths for a scoped refresh. */
  notify(paths: readonly string[]): void;
  /** Paths queued or being indexed — index content for them may be stale. */
  getDirtyPaths(): ReadonlySet<string>;
  dispose(): void;
}

export interface CreateDebouncedIncrementalIndexTriggerOptions {
  workspaceRoot: string;
  /** Debounce idle before flush (default 750ms). */
  debounceMs?: number;
  /** Cap paths per flush (default 400); the rest flush right after. */
  maxPathsPerFlush?: number;
  /** Retry delay ceiling after skipped/failed flushes (default 5s). */
  maxRetryMs?: number;
  /**
   * When true (default), if `.mitii/index.lock` is held, re-arm the timer
   * instead of flushing (never preempt a full index).
   */
  respectIndexLock?: boolean;
  /**
   * Invoked with the coalesced relative paths. Return `{ status }` with a
   * retry status (see INCREMENTAL_INDEX_RETRY_STATUSES) to have the paths
   * re-queued; throwing also re-queues them.
   */
  onFlush: (
    filePaths: readonly string[],
  ) => void | IncrementalIndexFlushOutcome | Promise<void | IncrementalIndexFlushOutcome>;
  /** Optional error sink for flush failures (paths are still retried). */
  onError?: (error: unknown, filePaths: readonly string[]) => void;
}

function needsRetry(outcome: void | IncrementalIndexFlushOutcome): boolean {
  const status = outcome && typeof outcome === "object" ? outcome.status : undefined;
  return (
    typeof status === "string" &&
    (INCREMENTAL_INDEX_RETRY_STATUSES as readonly string[]).includes(status)
  );
}

export function createDebouncedIncrementalIndexTrigger(
  options: CreateDebouncedIncrementalIndexTriggerOptions,
): DebouncedIncrementalIndexTrigger {
  const debounceMs = options.debounceMs ?? INCREMENTAL_INDEX_DEBOUNCE_MS;
  const maxPaths =
    options.maxPathsPerFlush ?? INCREMENTAL_INDEX_MAX_PATHS_PER_FLUSH;
  const maxRetryMs = options.maxRetryMs ?? INCREMENTAL_INDEX_MAX_RETRY_MS;
  const respectLock = options.respectIndexLock !== false;
  const mitiiDir = join(options.workspaceRoot, ".mitii");

  const pending = new Set<string>();
  const inFlightPaths = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;
  let flushing = false;
  let retryDelayMs = 0;

  const arm = (delayMs: number): void => {
    if (disposed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, delayMs);
  };

  const backoff = (): number => {
    retryDelayMs = Math.min(
      maxRetryMs,
      retryDelayMs === 0 ? debounceMs : retryDelayMs * 2,
    );
    return retryDelayMs;
  };

  const requeue = (filePaths: readonly string[]): void => {
    for (const path of filePaths) pending.add(path);
  };

  function flush(): void {
    timer = null;
    if (disposed || pending.size === 0) return;
    // One flush at a time; the running one re-arms when it finishes.
    if (flushing) return;

    if (respectLock && isIndexLockHeld(mitiiDir).held) {
      arm(debounceMs);
      return;
    }

    const filePaths = [...pending].slice(0, maxPaths);
    for (const path of filePaths) {
      pending.delete(path);
      inFlightPaths.add(path);
    }
    flushing = true;

    const run = async (): Promise<boolean> => {
      try {
        const outcome = await options.onFlush(filePaths);
        return !needsRetry(outcome);
      } catch (error) {
        options.onError?.(error, filePaths);
        return false;
      }
    };

    void run().then((indexed) => {
      flushing = false;
      for (const path of filePaths) inFlightPaths.delete(path);
      if (disposed) return;
      if (!indexed) {
        requeue(filePaths);
        arm(backoff());
        return;
      }
      retryDelayMs = 0;
      // Overflow or paths that changed during the flush go next.
      if (pending.size > 0) arm(0);
    });
  }

  return {
    notify(paths) {
      if (disposed) return;
      let added = false;
      for (const path of paths) {
        if (!path || path === ".") continue;
        pending.add(path);
        added = true;
      }
      if (!added) return;
      // A flush in progress re-arms itself; a retry backoff keeps its delay.
      if (flushing || retryDelayMs > 0) {
        if (!timer && !flushing) arm(debounceMs);
        return;
      }
      arm(debounceMs);
    },
    getDirtyPaths() {
      return new Set([...pending, ...inFlightPaths]);
    },
    dispose() {
      disposed = true;
      if (timer) clearTimeout(timer);
      timer = null;
      pending.clear();
      inFlightPaths.clear();
    },
  };
}
