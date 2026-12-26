import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  beginLiveRun,
  bindLiveRunCancel,
  cancelLiveRun,
  finishLiveRun,
  followLiveRun,
  hasLiveRun,
  isActiveLiveRun,
  publishLiveRunLine,
  resetLiveRuns,
} from '../src/engine/chat/liveRunHub.js';

afterEach(() => {
  resetLiveRuns();
});

describe('liveRunHub', () => {
  it('replays buffered lines from the attach cursor', async () => {
    beginLiveRun('run_1');
    publishLiveRunLine('run_1', { op: 'ready', id: 'run_1', mode: 'ask' });
    publishLiveRunLine('run_1', {
      op: 'event',
      id: 'run_1',
      event: { type: 'status', at: 'now', detail: 'working' } as never,
    });
    finishLiveRun('run_1');

    const lines = [];
    for await (const line of followLiveRun('run_1', 1)) {
      lines.push(line);
    }
    expect(lines).toHaveLength(1);
    expect(lines[0]?.op).toBe('event');
    expect(hasLiveRun('run_1')).toBe(true);
    expect(isActiveLiveRun('run_1')).toBe(false);
  });

  it('keeps an in-flight session when begin is called again', async () => {
    beginLiveRun('run_2');
    publishLiveRunLine('run_2', { op: 'ready', id: 'run_2', mode: 'agent' });
    beginLiveRun('run_2');
    const seen: string[] = [];
    const follow = (async () => {
      for await (const line of followLiveRun('run_2', 0)) {
        seen.push(line.op);
      }
    })();
    finishLiveRun('run_2');
    await follow;
    expect(seen).toEqual(['ready']);
  });

  it('cancels after bind and queues cancel before bind', () => {
    beginLiveRun('run_3');
    expect(cancelLiveRun('run_3')).toBe(true);
    const cancel = vi.fn();
    bindLiveRunCancel('run_3', cancel);
    expect(cancel).toHaveBeenCalledWith('user_cancelled');

    beginLiveRun('run_4');
    const later = vi.fn();
    bindLiveRunCancel('run_4', later);
    expect(cancelLiveRun('run_4', 'user_cancelled')).toBe(true);
    expect(later).toHaveBeenCalledWith('user_cancelled');
  });
});
