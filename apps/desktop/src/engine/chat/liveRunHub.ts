/** In-memory live-run buffer so a dropped renderer can reattach. */

import type { DesktopPromptStreamLine } from '../../shared/protocol.js';

interface LiveRunSession {
  id: string;
  lines: DesktopPromptStreamLine[];
  done: boolean;
  cancel?: (reason?: string) => void;
  pendingCancel?: string;
  waiters: Array<() => void>;
}

const sessions = new Map<string, LiveRunSession>();
const MAX_RETAINED_SESSIONS = 8;

function notify(session: LiveRunSession): void {
  const waiters = session.waiters.splice(0);
  for (const waiter of waiters) waiter();
}

function trimRetainedSessions(): void {
  if (sessions.size <= MAX_RETAINED_SESSIONS) return;
  for (const [id, session] of sessions) {
    if (sessions.size <= MAX_RETAINED_SESSIONS) return;
    if (session.done) sessions.delete(id);
  }
}

export function beginLiveRun(id: string): void {
  const existing = sessions.get(id);
  if (existing && !existing.done) return;
  sessions.set(id, {
    id,
    lines: [],
    done: false,
    waiters: [],
  });
  trimRetainedSessions();
}

export function bindLiveRunCancel(
  id: string,
  cancel: (reason?: string) => void,
): void {
  const session = sessions.get(id);
  if (!session || session.done) return;
  session.cancel = cancel;
  if (session.pendingCancel) {
    const reason = session.pendingCancel;
    session.pendingCancel = undefined;
    cancel(reason);
  }
}

export function publishLiveRunLine(
  id: string,
  line: DesktopPromptStreamLine,
): void {
  const session = sessions.get(id);
  if (!session || session.done) return;
  session.lines.push(line);
  notify(session);
}

export function finishLiveRun(id: string): void {
  const session = sessions.get(id);
  if (!session || session.done) return;
  session.done = true;
  session.cancel = undefined;
  notify(session);
  trimRetainedSessions();
}

export function cancelLiveRun(
  id: string,
  reason = 'user_cancelled',
): boolean {
  const session = sessions.get(id);
  if (!session || session.done) return false;
  if (!session.cancel) {
    session.pendingCancel = reason;
    return true;
  }
  session.cancel(reason);
  return true;
}

export function hasLiveRun(id: string): boolean {
  return sessions.has(id);
}

export function isActiveLiveRun(id: string): boolean {
  const session = sessions.get(id);
  return Boolean(session && !session.done);
}

export async function* followLiveRun(
  id: string,
  after = 0,
): AsyncGenerator<DesktopPromptStreamLine> {
  const session = sessions.get(id);
  if (!session) return;
  let index = Math.max(0, after);
  for (;;) {
    while (index < session.lines.length) {
      yield session.lines[index]!;
      index += 1;
    }
    if (session.done) return;
    await new Promise<void>((resolve) => {
      session.waiters.push(resolve);
    });
  }
}

/** Test-only: drop retained sessions between cases. */
export function resetLiveRuns(): void {
  sessions.clear();
}
