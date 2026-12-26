import { describe, expect, it, vi } from 'vitest';

import {
  canReattachDroppedStream,
  createStreamProgress,
  runStreamWithReconnect,
} from '../src/renderer/chat/streamReconnect';

describe('runStreamWithReconnect', () => {
  it('reattaches after a mid-stream Failed to fetch', async () => {
    const progress = createStreamProgress('prompt_1');
    const start = vi.fn(async () => {
      progress.started = true;
      progress.lines = 3;
      throw new TypeError('Failed to fetch');
    });
    const attach = vi.fn(async () => 'done');
    const refreshEngine = vi.fn(async () => undefined);

    await expect(
      runStreamWithReconnect({
        signal: new AbortController().signal,
        progress,
        start,
        attach,
        refreshEngine,
        attempts: 3,
      }),
    ).resolves.toBe('done');

    expect(start).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledTimes(1);
    expect(refreshEngine).toHaveBeenCalledTimes(1);
  });

  it('retries start when the stream never produced a line', async () => {
    const progress = createStreamProgress('prompt_2');
    const start = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce('ok');
    const attach = vi.fn();

    await expect(
      runStreamWithReconnect({
        signal: new AbortController().signal,
        progress,
        start,
        attach,
        refreshEngine: async () => undefined,
        attempts: 3,
      }),
    ).resolves.toBe('ok');

    expect(start).toHaveBeenCalledTimes(2);
    expect(attach).not.toHaveBeenCalled();
  });

  it('does not reattach after the user aborted', async () => {
    const progress = createStreamProgress('prompt_3');
    const controller = new AbortController();
    controller.abort();
    expect(
      canReattachDroppedStream(
        new TypeError('Failed to fetch'),
        controller.signal,
        progress,
      ),
    ).toBe(false);

    const attach = vi.fn(async () => 'nope');
    await expect(
      runStreamWithReconnect({
        signal: controller.signal,
        progress,
        start: async () => {
          throw new TypeError('Failed to fetch');
        },
        attach,
        refreshEngine: async () => undefined,
      }),
    ).rejects.toThrow(/Failed to fetch/);
    expect(attach).not.toHaveBeenCalled();
  });

  it('keeps attaching after repeated network-service drops', async () => {
    const progress = createStreamProgress('prompt_4');
    const start = vi.fn(async () => {
      progress.started = true;
      progress.lines = 4;
      throw new TypeError('Failed to fetch');
    });
    const attach = vi
      .fn()
      .mockRejectedValueOnce(new Error('stream_incomplete'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce('reattached');

    await expect(
      runStreamWithReconnect({
        signal: new AbortController().signal,
        progress,
        start,
        attach,
        refreshEngine: async () => undefined,
        attempts: 5,
        delayMs: 1,
      }),
    ).resolves.toBe('reattached');

    expect(start).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledTimes(3);
  });
});
