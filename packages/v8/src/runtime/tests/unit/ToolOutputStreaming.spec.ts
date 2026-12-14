import { describe, expect, it, vi } from "vitest";

import { executeViaToolRuntime } from "../../adapters/tools/ExecuteViaToolRuntime";
import { StoreManager } from "../../helpers/store";
import { ToolCallCache } from "../../helpers/store/ToolCallCache";
import { runTurnLoopToolCalls } from "../../helpers/turn/RunTurnLoopToolCalls";

const grant = {
  allowedTools: ["run_command"],
  allowedEffects: ["process_execute", "workspace_write"],
  maximumWorkspaceEffect: "write" as const,
  approvalMode: "never" as const,
};

describe("live tool output", () => {
  it("forwards the run signal and output observer into the tool pipeline", async () => {
    const execute = vi.fn().mockResolvedValue({ status: "succeeded", output: {} });
    const port = executeViaToolRuntime({
      pipeline: { execute } as never,
      workspaceRoot: "/tmp/ws",
    });
    const controller = new AbortController();
    const onOutput = vi.fn();
    await port.execute({
      toolId: "read_file",
      args: { path: "a.ts" },
      invocationId: "inv_1",
      grant: {
        allowedTools: ["read_file"],
        maximumWorkspaceEffect: "read",
        allowedEffects: ["workspace_read"],
      },
      signal: controller.signal,
      onOutput,
    });
    expect(execute.mock.calls[0]![1]).toEqual({
      signal: controller.signal,
      onOutput,
    });
  });

  it("turns live command output into tool_output events for that call", async () => {
    const pushed: Array<Record<string, unknown>> = [];
    const controller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    await runTurnLoopToolCalls({
      toolCalls: [{ callId: "c1", toolId: "run_command", args: { argv: ["x"] } }],
      grant,
      runId: "run-1",
      route: "execute",
      store: StoreManager.create("streaming"),
      journal: [],
      messages: [],
      toolSummaries: [],
      denials: [],
      reasonCodes: [],
      toolCache: new ToolCallCache(),
      tools: {
        execute: async (input) => {
          // Root observation calls share this port; only the command streams.
          if (input.toolId !== "run_command") return { ok: true, output: {} };
          seenSignal = input.signal;
          input.onOutput?.({ stream: "stdout", text: "building…\n" });
          return { ok: true, output: { exitCode: 0 } };
        },
      },
      enableExtendedGates: false,
      sink: { push: (e: unknown) => void pushed.push(e as never) } as never,
      abortSignal: controller.signal,
    });
    expect(seenSignal).toBe(controller.signal);
    const started = pushed.findIndex((e) => e.type === "tool_started");
    const output = pushed.findIndex((e) => e.type === "tool_output");
    const completed = pushed.findIndex((e) => e.type === "tool_completed");
    expect(started).toBeGreaterThanOrEqual(0);
    expect(output).toBeGreaterThan(started);
    expect(completed).toBeGreaterThan(output);
    expect(pushed[output]).toMatchObject({
      callId: "c1",
      stream: "stdout",
      text: "building…\n",
    });
  });
});
