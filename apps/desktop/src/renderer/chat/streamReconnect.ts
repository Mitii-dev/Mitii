/** Reattach a dropped NDJSON run instead of asking the user to retry. */

import { type DesktopActivityItem } from '../../shared/activity.js';
import { isTransientEngineNetworkError } from '../shell/engineNetwork.js';
import type { NarrationAnchor } from './narration.js';

export interface StreamProgress {
  started: boolean;
  lines: number;
  streamId?: string;
  assistant: string;
  activity: DesktopActivityItem[];
  textAnchors?: NarrationAnchor[];
}

export function createStreamProgress(streamId?: string): StreamProgress {
  return {
    started: false,
    lines: 0,
    assistant: '',
    activity: [],
    ...(streamId ? { streamId } : {}),
  };
}

export function canReattachDroppedStream(
  err: unknown,
  signal: AbortSignal | undefined,
  progress: StreamProgress,
): boolean {
  if (signal?.aborted) return false;
  if (!isTransientEngineNetworkError(err)) return false;
  return progress.started && Boolean(progress.streamId);
}

function reconnectDelayMs(attempt: number, delayMs: number): number {
  return Math.min(2_000, delayMs * (attempt + 1));
}

export async function runStreamWithReconnect<T>(params: {
  signal: AbortSignal;
  progress: StreamProgress;
  start: () => Promise<T>;
  attach: () => Promise<T>;
  refreshEngine: () => Promise<void>;
  attempts?: number;
  delayMs?: number;
  maxMs?: number;
}): Promise<T> {
  const delayMs = Math.max(0, params.delayMs ?? 400);
  const maxAttempts = params.attempts
    ? Math.max(1, params.attempts)
    : Number.POSITIVE_INFINITY;
  const reconnectWindowMs = Math.max(
    1_000,
    params.maxMs ?? (params.attempts ? 60_000 : 45_000),
  );
  let last: unknown;
  let attempt = 0;
  let droppedAt: number | undefined;
  for (;;) {
    try {
      if (params.progress.started && params.progress.streamId) {
        return await params.attach();
      }
      return await params.start();
    } catch (err) {
      last = err;
      attempt += 1;
      droppedAt ??= Date.now();
      if (params.signal.aborted) throw err;
      if (!isTransientEngineNetworkError(err)) throw err;
      if (attempt >= maxAttempts) throw err;
      if (Date.now() - droppedAt >= reconnectWindowMs) throw err;
      await params.refreshEngine();
      await new Promise((resolve) =>
        setTimeout(resolve, reconnectDelayMs(attempt - 1, delayMs)),
      );
      if (
        params.progress.started &&
        !canReattachDroppedStream(err, params.signal, params.progress)
      ) {
        throw err;
      }
    }
  }
  throw last;
}

/** Health ping that must not restart the engine — a restart would drop the live run. */
export async function pingEngineHealth(baseUrl: string): Promise<void> {
  try {
    await fetch(`${baseUrl}/health`);
  } catch {
    /* Chromium network-service recovery can fail fetches while the engine is up. */
  }
}
