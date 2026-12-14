import { describe, expect, it } from "vitest";

import { composeRuntime } from "../../adapters/compose/ComposeRuntime";
import { executeViaCallback } from "../../adapters/tools/ExecuteViaCallback";

const ASSESSMENT = JSON.stringify({
  schemaVersion: 1,
  primaryTaskIntent: "implementation",
  interactionIntent: "request",
  difficulty: "simple",
  taskBand: "small",
  risk: "low",
  scope: "repo",
  planningHint: "none",
  clarityConfidence: "high",
  askUserSuggested: false,
  reasonCodes: ["scripted_assess"],
});

describe("stopping a run while its approved call is running", () => {
  it("ends as cancelled, not completed", async () => {
    const abort = new AbortController();
    let resuming = false;
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0) {
            return { text: ASSESSMENT, toolCalls: [], reasonCodes: [] };
          }
          if (resuming) {
            return { text: "done", toolCalls: [], reasonCodes: [] };
          }
          return {
            text: "",
            toolCalls: [
              {
                callId: "c1",
                toolId: "apply_patch",
                args: { path: "README.md", patch: "---" },
              },
            ],
            reasonCodes: [],
          };
        },
      },
      tools: executeViaCallback(async () => {
        // The user presses stop while the approved call is executing.
        if (resuming) abort.abort();
        return { ok: false, reasonCode: "cancelled" };
      }),
    });

    const started = await runtime.start({
      start: {
        message: "rewrite README.md with a clear project overview",
        approvalMode: "every_mutation",
      },
      mode: "agent",
      runId: "cancel-resume-1",
    });
    expect(started.status).toBe("suspended");

    resuming = true;
    const resumed = await runtime.resume({
      runId: "cancel-resume-1",
      decision: "approve",
      target: "mutation",
      message: "rewrite README.md with a clear project overview",
      mode: "agent",
      abortSignal: abort.signal,
    });
    expect(resumed.status).toBe("cancelled");
    expect(resumed.reasonCodes).toContain(
      "runtime_resume_cancelled_during_approved_call",
    );
  });
});
