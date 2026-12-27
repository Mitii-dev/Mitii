import { describe, expect, it } from "vitest";

import { toolGrantSchema } from "../../../modules/decision-policy";
import { StoreManager } from "../../helpers/store";
import { ToolCallCache } from "../../helpers/store/ToolCallCache";
import { runTurnLoopToolCalls } from "../../helpers/turn/RunTurnLoopToolCalls";
import { settleApprovedMutationOnResume } from "../../helpers/turn/SettleApprovedMutationOnResume";
import { applyTaskSettleToStore } from "../../helpers/task";

const ARGV = ["tool-outside-allowlist", "--flag"];

function batchInput(
  approvalMode: "never" | "when_required" | "every_mutation",
  execute: (input: { toolId: string; args: unknown }) => Promise<unknown>,
) {
  const store = StoreManager.create(`policy-exception-${approvalMode}`);
  return {
    store,
    input: {
      toolCalls: [{ callId: "c1", toolId: "run_command", args: { argv: ARGV } }],
      grant: {
        allowedTools: ["run_command"],
        maximumWorkspaceEffect: "write" as const,
        approvalMode,
      },
      runId: "run-1",
      route: "execute" as const,
      store,
      journal: [],
      messages: [],
      toolSummaries: [],
      denials: [],
      reasonCodes: [],
      toolCache: new ToolCallCache(),
      tools: { execute } as never,
      enableExtendedGates: false,
      sink: undefined,
    },
  };
}

describe("command policy refusals ask instead of deny", () => {
  for (const mode of ["never", "when_required", "every_mutation"] as const) {
    it(`suspends for approval in ${mode} mode`, async () => {
      const { store, input } = batchInput(mode, async () => ({
        ok: false,
        reasonCode: "command_not_allowed",
      }));
      const batch = await runTurnLoopToolCalls(input);
      expect(batch.gate).toBeDefined();
      expect(store.getSlice("pendingMutationApproval")).toMatchObject(
        mode === "every_mutation"
          ? { toolId: "run_command" }
          : {
              toolId: "run_command",
              policyException: {
                toolId: "run_command",
                reason: "command_not_allowed",
                argv: ARGV,
              },
            },
      );
    });
  }

  it("asks for a refused read-only command on a read-only grant and runs it as a process", async () => {
    const executed: Array<{ toolId: string; grant?: { allowedTools?: string[]; approvedCommands?: string[][] } }> = [];
    const { store, input } = batchInput("never", async () => ({
      ok: false,
      reasonCode: "command_not_allowed",
    }));
    const readOnly = {
      ...input,
      toolCalls: [
        { callId: "c1", toolId: "run_readonly_command", args: { argv: ARGV } },
      ],
      grant: {
        allowedTools: ["run_readonly_command"],
        maximumWorkspaceEffect: "read" as const,
        approvalMode: "never" as const,
      },
    };
    const batch = await runTurnLoopToolCalls(readOnly);
    expect(batch.gate).toBeDefined();
    const pending = store.getSlice<{ toolId: string }>("pendingMutationApproval");
    expect(pending?.toolId).toBe("run_command");

    const resumed = await settleApprovedMutationOnResume({
      snapshot: {
        slices: {
          pendingMutationApproval: pending,
          decision: {
            toolGrant: {
              allowedTools: ["run_readonly_command"],
              maximumWorkspaceEffect: "read",
              allowedEffects: ["workspace_read"],
            },
          },
          turnLoopMessages: [],
        },
        capturedAt: "2026-01-01T00:00:00.000Z",
      } as never,
      tools: {
        execute: async (call: unknown) => {
          executed.push(call as never);
          return { ok: true, output: { exitCode: 0 } };
        },
      },
    });
    expect(resumed.settled).toBe(true);
    expect(executed[0]?.toolId).toBe("run_command");
    expect(executed[0]?.grant?.allowedTools).toContain("run_command");
    expect(executed[0]?.grant?.approvedCommands).toEqual([ARGV]);
  });

  it("leaves malformed calls as corrections for the model", async () => {
    const { store, input } = batchInput("never", async () => ({
      ok: false,
      reasonCode: "invalid_arguments",
    }));
    const batch = await runTurnLoopToolCalls(input);
    expect(batch.gate).toBeUndefined();
    expect(store.getSlice("pendingMutationApproval")).toBeUndefined();
  });

  it("runs only the approved argv on resume, via a single-call grant", async () => {
    const seen: Array<{ grant?: { approvedCommands?: string[][] } }> = [];
    const resumed = await settleApprovedMutationOnResume({
      snapshot: {
        slices: {
          pendingMutationApproval: {
            toolId: "run_command",
            invocationId: "inv-1",
            args: { argv: ARGV },
            policyException: { reason: "command_not_allowed", argv: ARGV },
          },
          turnLoopMessages: [
            {
              role: "tool",
              toolCallId: "inv-1",
              content: '{"ok":false,"reason":"pending_approval"}',
            },
          ],
        },
        capturedAt: "2026-01-01T00:00:00.000Z",
      } as never,
      tools: {
        execute: async (input: unknown) => {
          seen.push(input as never);
          return { ok: true, output: { exitCode: 0, argv: ARGV } };
        },
      },
    });
    expect(resumed.settled).toBe(true);
    expect(JSON.stringify(seen[0])).toContain("approvedCommands");
    expect(
      (seen[0] as { grant?: { approvedCommands?: string[][] } }).grant
        ?.approvedCommands,
    ).toEqual([ARGV]);
  });
});

describe("approving a plain process pause", () => {
  it("authorizes exactly that argv on resume", async () => {
    let grant: { approvedCommands?: string[][] } | undefined;
    await settleApprovedMutationOnResume({
      snapshot: {
        slices: {
          pendingMutationApproval: {
            toolId: "run_command",
            invocationId: "inv-2",
            args: { argv: ARGV },
          },
          turnLoopMessages: [],
        },
        capturedAt: "2026-01-01T00:00:00.000Z",
      } as never,
      tools: {
        execute: async (input: unknown) => {
          grant = (input as { grant?: typeof grant }).grant;
          return { ok: true, output: { exitCode: 0 } };
        },
      },
    });
    expect(grant?.approvedCommands).toEqual([ARGV]);
  });
});

describe("toolGrantSchema approvedCommands", () => {
  const field = toolGrantSchema.shape.approvedCommands;
  it("accepts exact argv lists and rejects empty ones", () => {
    expect(field.safeParse([ARGV]).success).toBe(true);
    expect(field.safeParse([[]]).success).toBe(false);
    expect(field.safeParse([[""]]).success).toBe(false);
  });
});

describe("environment-refused command evidence", () => {
  it("records the OS refusal and the program that really ran", () => {
    const store = StoreManager.create("env-denied");
    applyTaskSettleToStore({
      store,
      args: { argv: ["bash", "-c", "TMPDIR=/x pnpm test"] },
      effect: "process",
      status: "succeeded",
      toolId: "run_command",
      output: { exitCode: 1, stderr: "Error: listen EPERM 127.0.0.1\n" },
    });
    const run = store.getSlice<{
      commands?: Array<{
        commandLine: string;
        programLine?: string;
        environmentDenied?: string;
      }>;
    }>("activeTaskEvidence")?.commands?.[0];
    expect(run?.commandLine).toBe("bash -c TMPDIR=/x pnpm test");
    expect(run?.programLine).toBe("pnpm test");
    expect(run?.environmentDenied).toContain("EPERM");
  });

  function recordedRun(output: Record<string, unknown>) {
    const store = StoreManager.create("env-runtime");
    applyTaskSettleToStore({
      store,
      args: { argv: ["npm", "run", "desktop:test"] },
      effect: "process",
      status: "succeeded",
      toolId: "run_readonly_command",
      output,
    });
    return store.getSlice<{
      commands?: Array<{ exitCode: number | null; environmentDenied?: string }>;
    }>("activeTaskEvidence")?.commands?.[0];
  }

  it("records a runtime that would not start as environment-refused", () => {
    const run = recordedRun({
      exitCode: 1,
      hint: "WARN webdriver: WebDriverError: session not created: Chrome instance exited.",
    });
    expect(run?.environmentDenied).toContain("session not created");
  });

  it("records a program that could not be spawned as environment-refused", () => {
    const run = recordedRun({ exitCode: null, stderr: "Error: spawn wdio ENOENT" });
    expect(run?.exitCode).toBeNull();
    expect(run?.environmentDenied).toContain("ENOENT");
  });

  it("does not mark an ordinary test failure", () => {
    const run = recordedRun({ exitCode: 1, stderr: "1 failing\nAssertionError: 1 !== 2" });
    expect(run?.environmentDenied).toBeUndefined();
  });
});
