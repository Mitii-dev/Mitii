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

describe("declining an approval hands the refusal to the model", () => {
  it("continues the run with the declined call as a failed tool result", async () => {
    const executed: string[] = [];
    const seenAfterDeny: string[] = [];
    let resuming = false;
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0) {
            return { text: ASSESSMENT, toolCalls: [], reasonCodes: [] };
          }
          if (resuming) {
            for (const m of request.messages) {
              if (m.role === "tool" && typeof m.content === "string") {
                seenAfterDeny.push(m.content);
              }
            }
            return {
              text: "Understood — I left README.md alone.",
              toolCalls: [],
              reasonCodes: [],
            };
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
      tools: executeViaCallback(async ({ toolId }) => {
        executed.push(toolId);
        return { ok: true, output: { path: "README.md", changed: true } };
      }),
    });

    const started = await runtime.start({
      start: {
        message: "rewrite README.md with a clear project overview",
        approvalMode: "every_mutation",
      },
      mode: "agent",
      runId: "deny-continue-1",
    });
    expect(started.status).toBe("suspended");

    resuming = true;
    const resumed = await runtime.resume({
      runId: "deny-continue-1",
      decision: "reject",
      target: "mutation",
      message: "rewrite README.md with a clear project overview",
      mode: "agent",
    });

    expect(executed).not.toContain("apply_patch");
    // The run went on (the open task keeps it partial), not stopped.
    expect(["completed", "partially_completed"]).toContain(resumed.status);
    expect(resumed.reasonCodes).toContain("runtime_resume_mutation_denied");
    expect(resumed.reasonCodes).toContain("resume_mutation_denied_continues");
    expect(resumed.answer).toContain("left README.md alone");
    expect(seenAfterDeny.some((c) => c.includes("denied_by_user"))).toBe(true);
  });

  it("stops when there is no saved conversation to continue", async () => {
    const runtime = composeRuntime();
    const result = await runtime.resume({
      runId: "deny-none-1",
      decision: "reject",
      target: "mutation",
      message: "refactor helpers",
      mode: "agent",
    });
    expect(result.status).toBe("cancelled");
    expect(result.reasonCodes).toContain("runtime_resume_mutation_denied");
    expect(result.reasonCodes).toContain("resume_mutation_denied_no_conversation");
  });
});
