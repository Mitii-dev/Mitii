import { describe, expect, it } from "vitest";

import { runEventSchema } from "../../contracts/host";
import {
  pushRuntimeToolCompletedEvent,
  pushRuntimeToolStartedEvent,
} from "../../helpers/events/PushRuntimeModelEvents";

describe("tool events carry the effect class", () => {
  it("labels a command call as a process and a file read as a read", () => {
    const events: unknown[] = [];
    const sink = { push: (event: unknown) => events.push(event) };
    for (const toolName of ["run_command", "read_file"]) {
      const callId = `call-${toolName}`;
      pushRuntimeToolStartedEvent(sink as never, {
        runId: "r1",
        callId,
        toolName,
      });
      pushRuntimeToolCompletedEvent(sink as never, {
        runId: "r1",
        callId,
        toolName,
        status: "succeeded",
      });
    }
    const parsed = events.map((event) => runEventSchema.parse(event));
    const effects = parsed.map((event) =>
      "effect" in event ? event.effect : undefined,
    );
    expect(effects).toEqual(["process", "process", "read", "read"]);
  });

  it("still accepts events from hosts that do not send an effect", () => {
    expect(() =>
      runEventSchema.parse({
        type: "tool_started",
        runId: "r1",
        callId: "c1",
        toolName: "run_command",
        at: new Date().toISOString(),
      }),
    ).not.toThrow();
  });
});
