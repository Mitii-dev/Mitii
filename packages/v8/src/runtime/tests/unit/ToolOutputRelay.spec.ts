import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createToolOutputRelay,
  TOOL_OUTPUT_CALL_MAX_CHARS,
  TOOL_OUTPUT_EVENT_MAX_CHARS,
  TOOL_OUTPUT_FLUSH_MS,
} from "../../helpers/events/ToolOutputRelay";
import { runEventSchema } from "../../contracts/host";

function makeSink() {
  const events: Array<Record<string, unknown>> = [];
  return { events, sink: { push: (e: unknown) => void events.push(e as never) } };
}

describe("createToolOutputRelay", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("coalesces chunks that arrive within one window into one event", () => {
    const { events, sink } = makeSink();
    const relay = createToolOutputRelay({ sink: sink as never, runId: "r", callId: "c" });
    relay.onOutput({ stream: "stdout", text: "a" });
    relay.onOutput({ stream: "stdout", text: "b" });
    expect(events).toHaveLength(0);
    vi.advanceTimersByTime(TOOL_OUTPUT_FLUSH_MS);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "tool_output", stream: "stdout", text: "ab", callId: "c" });
  });

  it("keeps stdout and stderr in separate events, in order", () => {
    const { events, sink } = makeSink();
    const relay = createToolOutputRelay({ sink: sink as never, runId: "r", callId: "c" });
    relay.onOutput({ stream: "stdout", text: "out" });
    relay.onOutput({ stream: "stderr", text: "err" });
    relay.flush();
    expect(events.map((e) => [e.stream, e.text])).toEqual([
      ["stdout", "out"],
      ["stderr", "err"],
    ]);
  });

  it("splits oversized output into bounded events", () => {
    const { events, sink } = makeSink();
    const relay = createToolOutputRelay({ sink: sink as never, runId: "r", callId: "c" });
    relay.onOutput({ stream: "stdout", text: "x".repeat(TOOL_OUTPUT_EVENT_MAX_CHARS * 2 + 5) });
    relay.flush();
    expect(events.length).toBeGreaterThan(1);
    for (const event of events) {
      expect(String(event.text).length).toBeLessThanOrEqual(TOOL_OUTPUT_EVENT_MAX_CHARS);
    }
  });

  it("stops after the per-call cap and marks the last event truncated", () => {
    const { events, sink } = makeSink();
    const relay = createToolOutputRelay({ sink: sink as never, runId: "r", callId: "c" });
    relay.onOutput({ stream: "stdout", text: "y".repeat(TOOL_OUTPUT_CALL_MAX_CHARS) });
    relay.onOutput({ stream: "stdout", text: "more" });
    relay.onOutput({ stream: "stdout", text: "even more" });
    relay.flush();
    const total = events.reduce((n, e) => n + String(e.text).length, 0);
    expect(events.at(-1)).toMatchObject({ truncated: true });
    expect(events.filter((e) => e.truncated)).toHaveLength(1);
    expect(total).toBeLessThanOrEqual(TOOL_OUTPUT_CALL_MAX_CHARS + 40);
  });

  it("emits valid run events and is a no-op without a sink", () => {
    const { events, sink } = makeSink();
    const relay = createToolOutputRelay({ sink: sink as never, runId: "r", callId: "c" });
    relay.onOutput({ stream: "stderr", text: "oops\n" });
    relay.flush();
    expect(() => runEventSchema.parse(events[0])).not.toThrow();
    const silent = createToolOutputRelay({ sink: undefined, runId: "r", callId: "c" });
    expect(() => {
      silent.onOutput({ stream: "stdout", text: "x" });
      silent.flush();
    }).not.toThrow();
  });
});
