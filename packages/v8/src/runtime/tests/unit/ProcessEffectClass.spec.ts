import { describe, expect, it } from "vitest";

import { StoreManager } from "../../helpers/store";
import { ToolCallCache } from "../../helpers/store/ToolCallCache";
import { applyTaskSettleToStore } from "../../helpers/task";
import {
  WORKSPACE_EPOCH_SLICE,
  settleToolCallWithCache,
} from "../../helpers/turn/SettleToolCallWithCache";
import { runTurnLoopToolCalls } from "../../helpers/turn/RunTurnLoopToolCalls";
import { settleApprovedMutationOnResume } from "../../helpers/turn/SettleApprovedMutationOnResume";
import type { ToolEffectClass } from "../../tools";
import {
  classifyToolEffect,
  mayChangeWorkspace,
  needsMutationApproval,
} from "../../tools";

function harness() {
  const store = StoreManager.create("process-effect");
  const toolCache = new ToolCallCache();
  let journal: Awaited<ReturnType<typeof settleToolCallWithCache>>["journal"] =
    [];
  let invocation = 0;
  const executions: string[] = [];
  const run = async (toolId: string, args: unknown, effect: ToolEffectClass) => {
    invocation += 1;
    const result = await settleToolCallWithCache({
      journal,
      toolCache,
      store,
      toolId,
      args,
      effect,
      invocationId: `inv-${invocation}`,
      execute: async () => {
        executions.push(toolId);
        return { ok: true, output: { exitCode: 0, run: executions.length } };
      },
    });
    journal = result.journal;
    return result;
  };
  return { run, store, toolCache, executions };
}

describe("process effect class", () => {
  it("classifies program execution separately from reads and typed mutations", () => {
    expect(classifyToolEffect("run_command")).toBe("process");
    expect(classifyToolEffect("run_readonly_command")).toBe("read");
    expect(classifyToolEffect("apply_patch")).toBe("mutate");
    expect(mayChangeWorkspace("process")).toBe(true);
    expect(mayChangeWorkspace("mutate")).toBe(true);
    expect(mayChangeWorkspace("read")).toBe(false);
    expect(mayChangeWorkspace("external")).toBe(false);
  });

  it("asks before every process run only under every-mutation approval", () => {
    const decide = (approvalMode: "never" | "when_required" | "every_mutation") =>
      needsMutationApproval({
        effect: "process",
        toolId: "run_command",
        grant: { approvalMode },
      });
    expect(decide("never")).toBe(false);
    expect(decide("when_required")).toBe(false);
    expect(decide("every_mutation")).toBe(true);
  });

  it("never replays a process run from the read cache", async () => {
    const { run, executions } = harness();
    const call = { argv: ["tool", "--do-it"] };
    const first = await run("run_command", call, "process");
    const second = await run("run_command", call, "process");
    expect(first.status).toBe("succeeded");
    expect(second.status).toBe("succeeded");
    expect(executions).toEqual(["run_command", "run_command"]);
  });

  it("advances the workspace epoch and drops cached reads after a process run", async () => {
    const { run, store, toolCache, executions } = harness();
    const status = { paths: "all" };
    await run("read_git_status", status, "read");
    const cached = await run("read_git_status", status, "read");
    expect(cached.status).toBe("skipped_cache");

    const epochBefore = store.getSlice<number>(WORKSPACE_EPOCH_SLICE) ?? 0;
    const ran = await run("run_command", { argv: ["any-program"] }, "process");
    expect(ran.reasonCodes).toContain("process_run_workspace_epoch_advanced");
    expect(store.getSlice<number>(WORKSPACE_EPOCH_SLICE)).toBe(epochBefore + 1);
    expect(toolCache.contentSize()).toBe(0);

    const fresh = await run("read_git_status", status, "read");
    expect(fresh.status).toBe("succeeded");
    expect(executions.filter((id) => id === "read_git_status")).toHaveLength(2);
  });

  it("leaves the epoch alone when the process call was rejected", async () => {
    const { store, toolCache } = harness();
    const result = await settleToolCallWithCache({
      journal: [],
      toolCache,
      store,
      toolId: "run_command",
      args: { argv: ["blocked"] },
      effect: "process",
      invocationId: "inv-denied",
      execute: async () => ({ ok: false, reasonCode: "command_not_allowed" }),
    });
    expect(result.status).toBe("failed");
    expect(store.getSlice<number>(WORKSPACE_EPOCH_SLICE)).toBeUndefined();
  });

  it("records a finished process run as workspace-changing command evidence", () => {
    const store = StoreManager.create("process-evidence");
    applyTaskSettleToStore({
      store,
      args: { argv: ["any-program", "--flag"] },
      effect: "process",
      status: "succeeded",
      toolId: "run_command",
      output: { exitCode: 0, argv: ["any-program", "--flag"] },
    });
    applyTaskSettleToStore({
      store,
      args: { argv: ["inspect"] },
      effect: "read",
      status: "succeeded",
      toolId: "run_readonly_command",
      output: { exitCode: 0, argv: ["inspect"] },
    });
    const commands = store.getSlice<{
      commands?: Array<{ commandLine: string; mayChangeWorkspace?: boolean }>;
    }>("activeTaskEvidence")?.commands;
    expect(commands).toEqual([
      { commandLine: "any-program --flag", exitCode: 0, mayChangeWorkspace: true },
      { commandLine: "inspect", exitCode: 0 },
    ]);
  });

  it("settles an approved process run on resume with an advanced epoch", async () => {
    const resumed = await settleApprovedMutationOnResume({
      snapshot: {
        slices: {
          pendingMutationApproval: {
            toolId: "run_command",
            invocationId: "inv-approved",
            args: { argv: ["any-program"] },
          },
          turnLoopMessages: [
            {
              role: "tool",
              toolCallId: "inv-approved",
              content: '{"ok":false,"reason":"pending_approval"}',
            },
          ],
        },
        capturedAt: "2026-01-01T00:00:00.000Z",
      } as never,
      tools: {
        execute: async () => ({
          ok: true,
          output: { exitCode: 0, argv: ["any-program"] },
        }),
      },
    });
    expect(resumed.settled).toBe(true);
    const slices = resumed.snapshot?.slices as Record<string, unknown>;
    expect(slices[WORKSPACE_EPOCH_SLICE]).toBe(1);
    const evidence = slices.activeTaskEvidence as {
      commands?: Array<{ mayChangeWorkspace?: boolean }>;
    };
    expect(evidence.commands?.[0]?.mayChangeWorkspace).toBe(true);
  });

  it("turn loop counts a successful process run as the agent acting", async () => {
    const store = StoreManager.create("process-turn");
    const batch = await runTurnLoopToolCalls({
      toolCalls: [{ callId: "c1", toolId: "run_command", args: { argv: ["any-program"] } }],
      grant: {
        allowedTools: ["run_command"],
        maximumWorkspaceEffect: "write",
        approvalMode: "never",
      },
      runId: "run-1",
      route: "execute",
      store,
      journal: [],
      messages: [],
      toolSummaries: [],
      denials: [],
      reasonCodes: [],
      toolCache: new ToolCallCache(),
      tools: {
        execute: async () => ({ ok: true, output: { exitCode: 0 } }),
      },
      enableExtendedGates: false,
      sink: undefined,
    });
    expect(batch.usedMutationTool).toBe(true);
    expect(batch.gate).toBeUndefined();
  });

  it("turn loop pauses a process run for approval under every-mutation mode", async () => {
    const store = StoreManager.create("process-turn-approval");
    const executed: string[] = [];
    const batch = await runTurnLoopToolCalls({
      toolCalls: [{ callId: "c1", toolId: "run_command", args: { argv: ["any-program"] } }],
      grant: {
        allowedTools: ["run_command"],
        maximumWorkspaceEffect: "write",
        approvalMode: "every_mutation",
      },
      runId: "run-1",
      route: "execute",
      store,
      journal: [],
      messages: [],
      toolSummaries: [],
      denials: [],
      reasonCodes: [],
      toolCache: new ToolCallCache(),
      tools: {
        execute: async (input) => {
          executed.push(input.toolId);
          return { ok: true, output: { exitCode: 0 } };
        },
      },
      enableExtendedGates: false,
      sink: undefined,
    });
    expect(batch.gate).toBeDefined();
    expect(executed).toEqual([]);
    expect(store.getSlice("pendingMutationApproval")).toMatchObject({
      toolId: "run_command",
    });
  });
});
