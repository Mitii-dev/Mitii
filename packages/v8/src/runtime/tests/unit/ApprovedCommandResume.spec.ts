import { describe, expect, it } from "vitest";

import {
  InMemoryFileSystemAdapter,
  InMemoryNetworkAdapter,
  InMemoryProcessAdapter,
  ToolRuntimePipeline,
  directory,
} from "../../../tool-runtime";
import { executeViaToolRuntime } from "../../adapters/tools/ExecuteViaToolRuntime";
import { settleApprovedMutationOnResume } from "../../helpers/turn/SettleApprovedMutationOnResume";
import type { StoreSnapshot } from "../../helpers/store/StoreSnapshot";

/** Program text with the punctuation the command policy refuses by default. */
const ARGV = [
  "node",
  "-e",
  "let i=0;const t=setInterval(()=>{console.log('tick '+(++i))},1000)",
];

function realTools(onRun?: (argv: readonly string[]) => void) {
  const pipeline = new ToolRuntimePipeline({
    fileSystem: new InMemoryFileSystemAdapter("/workspace", directory({})),
    process: new InMemoryProcessAdapter(async (request) => {
      onRun?.(request.argv);
      return {
        exitCode: 0,
        stdout: "ran",
        stderr: "",
        timedOut: false,
        cancelled: false,
        truncated: false,
      };
    }),
    network: new InMemoryNetworkAdapter(() => ({ status: 200, body: "" })),
  });
  return executeViaToolRuntime({ pipeline, workspaceRoot: "/workspace" });
}

/** The state a read-only route leaves behind when a command needs approval. */
function pausedSnapshot(route: "repository_answer" | "execute"): StoreSnapshot {
  const readOnly = route !== "execute";
  return {
    slices: {
      decision: {
        route,
        toolGrant: {
          allowedTools: readOnly
            ? ["read_file", "run_readonly_command"]
            : ["read_file", "apply_patch", "run_command"],
          maximumWorkspaceEffect: readOnly ? "read" : "write",
          allowedEffects: readOnly
            ? ["workspace_read"]
            : ["workspace_read", "workspace_write", "process_execute"],
          pathScopes: ["."],
        },
      },
      turnLoopMessages: [],
      pendingMutationApproval: {
        toolId: "run_command",
        invocationId: "inv-1",
        args: { argv: ARGV },
        policyException: {
          toolId: "run_command",
          reason: "command_not_allowed",
          argv: ARGV,
        },
      },
    },
    capturedAt: new Date().toISOString(),
  } as unknown as StoreSnapshot;
}

describe("approving a command on resume", () => {
  for (const route of ["repository_answer", "execute"] as const) {
    it(`runs the exact approved command when the route was ${route}`, async () => {
      const ran: Array<readonly string[]> = [];
      const settled = await settleApprovedMutationOnResume({
        snapshot: pausedSnapshot(route),
        tools: realTools((argv) => ran.push(argv)),
      });
      expect(settled.settled).toBe(true);
      expect(settled.failure).toBeUndefined();
      expect(ran).toEqual([ARGV]);
    });
  }

  it("hands a timed-out approved command to the model with its partial output", async () => {
    const settled = await settleApprovedMutationOnResume({
      snapshot: pausedSnapshot("execute"),
      tools: {
        execute: async () => ({
          ok: false,
          reasonCode: "timeout",
          output: { stdout: "tick 1\ntick 2\n", timedOut: true },
        }),
      },
    });
    expect(settled.settled).toBe(false);
    expect(settled.canContinueLoop).toBe(true);
    const messages = settled.snapshot?.slices.turnLoopMessages as Array<{
      role: string;
      toolCallId?: string;
      content: string;
    }>;
    const result = messages.find((m) => m.toolCallId === "inv-1");
    expect(result?.content).toContain("tick 2");
    expect(result?.content).toContain("timeout");
  });

  it("keeps a refused approved call as a result and explains it", async () => {
    const settled = await settleApprovedMutationOnResume({
      snapshot: pausedSnapshot("execute"),
      tools: {
        execute: async () => ({
          ok: false,
          reasonCode: "effect_not_granted",
          warnings: ["process_execute is not granted"],
        }),
      },
    });
    expect(settled.settled).toBe(false);
    expect(settled.canContinueLoop).toBe(true);
    expect(settled.failure).toMatchObject({ code: "effect_not_granted" });
    expect(settled.failure?.message).toContain("node -e");
    const messages = settled.snapshot?.slices.turnLoopMessages as Array<{
      content: string;
    }>;
    expect(messages.at(-1)?.content).toContain("process_execute is not granted");
  });

  it("logs the executed approved command", async () => {
    const events: Array<{ type: string; toolName?: string; status?: string }> =
      [];
    const settled = await settleApprovedMutationOnResume({
      snapshot: pausedSnapshot("execute"),
      tools: realTools(),
      runId: "run-1",
      eventSink: {
        push: (event) => {
          events.push(event as { type: string; toolName?: string; status?: string });
        },
      },
    });
    expect(settled.settled).toBe(true);
    expect(events.map((event) => event.type)).toEqual([
      "tool_started",
      "tool_completed",
    ]);
    expect(events[1]?.status).toBe("succeeded");
    expect(settled.snapshot?.slices.approvedCommands).toEqual([ARGV]);
  });

  it("fails the run only when there is no conversation to continue", async () => {
    const settled = await settleApprovedMutationOnResume({
      snapshot: undefined,
      checkpointPayload: { toolId: "run_command", callId: "inv-9", args: { argv: ARGV } },
      tools: {
        execute: async () => ({ ok: false, reasonCode: "effect_not_granted" }),
      },
    });
    expect(settled.canContinueLoop).toBe(false);
    expect(settled.failure).toMatchObject({ code: "effect_not_granted" });
  });
});
