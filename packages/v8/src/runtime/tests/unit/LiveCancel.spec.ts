import { describe, expect, it } from "vitest";

import {
  createLiveAgentRunHandleFromRuntimeResume,
  createLiveAgentRunHandleFromRuntimeStart,
} from "../../adapters/bridge/CreateLiveAgentRunHandle";
import { composeRuntime } from "../../adapters/compose/ComposeRuntime";
import { executeViaCallback } from "../../adapters/tools/ExecuteViaCallback";

const ASSESSMENT = JSON.stringify({
  schemaVersion: 1,
  primaryTaskIntent: "feature",
  interactionIntent: "act",
  difficulty: "simple",
  taskBand: "small",
  risk: "low",
  scope: "single_location",
  planningHint: "none",
  clarityConfidence: "high",
  askUserSuggested: false,
  reasonCodes: ["scripted_assess"],
});

const ASK = "update src/a.ts with a clear export";

async function waitFor(predicate: () => boolean): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > 2_000) {
      throw new Error("timed out waiting for in-flight model call");
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe("live cancel keeps the engine handle usable", () => {
  it("start cancel while a model call is in flight settles cancelled", async () => {
    let hanging = false;
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0) {
            return { text: ASSESSMENT, toolCalls: [], reasonCodes: [] };
          }
          hanging = true;
          return new Promise(() => undefined);
        },
      },
      tools: executeViaCallback(async () => ({ ok: true, output: {} })),
    });

    const handle = createLiveAgentRunHandleFromRuntimeStart({
      runtime,
      start: { message: ASK, approvalMode: "never" },
      mode: "agent",
      runId: "live-cancel-start",
    });
    const eventsDone = (async () => {
      for await (const _event of handle.events) {
        // Drain so cancel cannot leave the channel unread.
      }
    })();

    await waitFor(() => hanging);
    handle.cancel();
    const result = await handle.result;
    await eventsDone;
    expect(result.status).toBe("cancelled");
    expect(result.warnings).toContain("runtime_cancelled");
    const checkpoint = await runtime.loadCheckpoint("live-cancel-start");
    expect(checkpoint?.suspensionKind).toBe("heartbeat");
    expect(checkpoint?.payload.heartbeat).toBe(true);
  });

  it("resume cancel while a model call is in flight settles cancelled", async () => {
    let hanging = false;
    let resuming = false;
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0) {
            return { text: ASSESSMENT, toolCalls: [], reasonCodes: [] };
          }
          if (resuming) {
            hanging = true;
            return new Promise(() => undefined);
          }
          return {
            text: "",
            toolCalls: [
              {
                callId: "c1",
                toolId: "apply_patch",
                args: { path: "src/a.ts", patch: "---" },
              },
            ],
            reasonCodes: [],
          };
        },
      },
      tools: executeViaCallback(async () => ({ ok: true, output: {} })),
    });

    const started = await runtime.start({
      start: { message: ASK, approvalMode: "every_mutation" },
      mode: "agent",
      runId: "live-cancel-resume",
    });
    expect(started.status).toBe("suspended");

    resuming = true;
    const handle = createLiveAgentRunHandleFromRuntimeResume({
      runtime,
      resume: {
        runId: "live-cancel-resume",
        decision: "approve",
        target: "mutation",
        message: ASK,
        mode: "agent",
      },
    });
    const eventsDone = (async () => {
      for await (const _event of handle.events) {
        // Drain so cancel cannot leave the channel unread.
      }
    })();

    await waitFor(() => hanging);
    handle.cancel();
    const result = await handle.result;
    await eventsDone;
    expect(result.status).toBe("cancelled");
    expect(result.warnings).toContain("runtime_cancelled");
  });

  it("continue after cancel restores the heartbeat desk", async () => {
    let hanging = false;
    let allowFinish = false;
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0) {
            return { text: ASSESSMENT, toolCalls: [], reasonCodes: [] };
          }
          if (!allowFinish) {
            hanging = true;
            return new Promise(() => undefined);
          }
          return { text: "continued", toolCalls: [], reasonCodes: [] };
        },
      },
      tools: executeViaCallback(async () => ({ ok: true, output: {} })),
    });

    const handle = createLiveAgentRunHandleFromRuntimeStart({
      runtime,
      start: { message: ASK, approvalMode: "never" },
      mode: "agent",
      runId: "live-cancel-continue",
    });
    const eventsDone = (async () => {
      for await (const _event of handle.events) {
        // Drain so cancel cannot leave the channel unread.
      }
    })();

    await waitFor(() => hanging);
    handle.cancel();
    const cancelled = await handle.result;
    await eventsDone;
    expect(cancelled.status).toBe("cancelled");

    const checkpoint = await runtime.loadCheckpoint("live-cancel-continue");
    expect(checkpoint?.suspensionKind).toBe("heartbeat");
    const snapshot = checkpoint?.payload.storeSnapshot as
      | { cancelling?: boolean }
      | undefined;
    expect(snapshot?.cancelling).toBe(false);

    allowFinish = true;
    const continued = await runtime.resume({
      runId: "live-cancel-continue",
      decision: "continue",
      message: ASK,
      mode: "agent",
    });
    expect(continued.status).not.toBe("cancelled");
    expect(continued.reasonCodes).toContain(
      "runtime_resume_from_gate_checkpoint",
    );
  });
});
