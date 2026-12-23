import { afterEach, describe, expect, it, vi } from "vitest";

import { createDebouncedIncrementalIndexTrigger } from "./createDebouncedIncrementalIndexTrigger.js";

describe("createDebouncedIncrementalIndexTrigger", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("coalesces paths and flushes once after debounce", async () => {
    vi.useFakeTimers();
    const flushed: string[][] = [];
    const trigger = createDebouncedIncrementalIndexTrigger({
      workspaceRoot: "/tmp/mitii-index-trigger-test",
      respectIndexLock: false,
      debounceMs: 100,
      onFlush: (paths) => {
        flushed.push([...paths]);
      },
    });

    trigger.notify(["a.ts", "b.ts"]);
    trigger.notify(["b.ts", "c.ts"]);
    expect(flushed).toEqual([]);

    await vi.advanceTimersByTimeAsync(100);
    expect(flushed).toHaveLength(1);
    expect(flushed[0]!.sort()).toEqual(["a.ts", "b.ts", "c.ts"]);

    trigger.dispose();
  });

  it("indexes every path when more than one batch is pending", async () => {
    vi.useFakeTimers();
    const flushed: string[][] = [];
    const trigger = createDebouncedIncrementalIndexTrigger({
      workspaceRoot: "/tmp/mitii-index-trigger-test",
      respectIndexLock: false,
      debounceMs: 100,
      maxPathsPerFlush: 400,
      onFlush: (paths) => {
        flushed.push([...paths]);
      },
    });
    const paths = Array.from({ length: 450 }, (_, i) => `f${i}.ts`);
    trigger.notify(paths);

    await vi.advanceTimersByTimeAsync(100);
    await vi.advanceTimersByTimeAsync(10);
    expect(flushed.map((batch) => batch.length)).toEqual([400, 50]);
    expect(new Set(flushed.flat())).toEqual(new Set(paths));
    expect(trigger.getDirtyPaths().size).toBe(0);
    trigger.dispose();
  });

  it.each(["skipped", "deferred", "locked"])(
    "re-queues paths when the indexer reports %s",
    async (status) => {
      vi.useFakeTimers();
      const flushed: string[][] = [];
      let calls = 0;
      const trigger = createDebouncedIncrementalIndexTrigger({
        workspaceRoot: "/tmp/mitii-index-trigger-test",
        respectIndexLock: false,
        debounceMs: 100,
        onFlush: (paths) => {
          calls += 1;
          flushed.push([...paths]);
          return calls === 1 ? { status } : { status: "indexed" };
        },
      });
      trigger.notify(["a.ts"]);
      await vi.advanceTimersByTimeAsync(100);
      expect(trigger.getDirtyPaths().has("a.ts")).toBe(true);

      await vi.advanceTimersByTimeAsync(100);
      expect(flushed).toEqual([["a.ts"], ["a.ts"]]);
      expect(trigger.getDirtyPaths().size).toBe(0);
      trigger.dispose();
    },
  );

  it("re-queues paths when the indexer throws, and reports the error", async () => {
    vi.useFakeTimers();
    const errors: unknown[] = [];
    let calls = 0;
    const trigger = createDebouncedIncrementalIndexTrigger({
      workspaceRoot: "/tmp/mitii-index-trigger-test",
      respectIndexLock: false,
      debounceMs: 100,
      onFlush: () => {
        calls += 1;
        if (calls === 1) throw new Error("index.lock held");
      },
      onError: (error) => errors.push(error),
    });
    trigger.notify(["a.ts"]);
    await vi.advanceTimersByTimeAsync(100);
    expect(errors).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toBe(2);
    expect(trigger.getDirtyPaths().size).toBe(0);
    trigger.dispose();
  });

  it("backs off between retries up to the ceiling", async () => {
    vi.useFakeTimers();
    const at: number[] = [];
    const started = Date.now();
    const trigger = createDebouncedIncrementalIndexTrigger({
      workspaceRoot: "/tmp/mitii-index-trigger-test",
      respectIndexLock: false,
      debounceMs: 100,
      maxRetryMs: 300,
      onFlush: () => {
        at.push(Date.now() - started);
        return { status: "deferred" };
      },
    });
    trigger.notify(["a.ts"]);
    await vi.advanceTimersByTimeAsync(1_000);
    // debounce 100, then retries after 100, 200, 300, 300 …
    expect(at.slice(0, 4)).toEqual([100, 200, 400, 700]);
    trigger.dispose();
  });

  it("indexes a file changed during an in-flight flush afterwards", async () => {
    vi.useFakeTimers();
    const flushed: string[][] = [];
    let release: (() => void) | undefined;
    const trigger = createDebouncedIncrementalIndexTrigger({
      workspaceRoot: "/tmp/mitii-index-trigger-test",
      respectIndexLock: false,
      debounceMs: 100,
      onFlush: (paths) => {
        flushed.push([...paths]);
        if (flushed.length === 1) {
          return new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        return undefined;
      },
    });
    trigger.notify(["a.ts"]);
    await vi.advanceTimersByTimeAsync(100);
    trigger.notify(["a.ts", "b.ts"]);
    expect(trigger.getDirtyPaths()).toEqual(new Set(["a.ts", "b.ts"]));
    await vi.advanceTimersByTimeAsync(500);
    expect(flushed).toHaveLength(1);

    release?.();
    await vi.advanceTimersByTimeAsync(10);
    expect(flushed).toEqual([["a.ts"], ["a.ts", "b.ts"]]);
    expect(trigger.getDirtyPaths().size).toBe(0);
    trigger.dispose();
  });

  it("does not flush after dispose", async () => {
    vi.useFakeTimers();
    const onFlush = vi.fn();
    const trigger = createDebouncedIncrementalIndexTrigger({
      workspaceRoot: "/tmp/mitii-index-trigger-test",
      respectIndexLock: false,
      debounceMs: 50,
      onFlush,
    });
    trigger.notify(["a.ts"]);
    trigger.dispose();
    await vi.advanceTimersByTimeAsync(100);
    expect(onFlush).not.toHaveBeenCalled();
  });
});
