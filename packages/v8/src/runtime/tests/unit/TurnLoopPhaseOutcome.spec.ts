import { describe, expect, it } from "vitest";

import { composeRuntime } from "../../adapters/compose/ComposeRuntime";
import { executeViaCallback } from "../../adapters/tools/ExecuteViaCallback";

describe("turn loop phase outcome", () => {
  it("settles a phase whose declared targets need no edit through record_phase_outcome", async () => {
    let turn = 0;
    const toolResults: string[] = [];
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0 && request.messages.length <= 2) {
            return {
              text: JSON.stringify({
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
              }),
              toolCalls: [],
              reasonCodes: ["scripted_assess"],
            };
          }
          for (const m of request.messages) {
            if (m.role === "tool" && m.content.includes("outcome_")) {
              toolResults.push(m.content);
            }
          }
          turn += 1;
          if (turn === 1) {
            return {
              text: "",
              toolCalls: [
                {
                  callId: "p1",
                  toolId: "apply_patch",
                  args: {
                    patches: [
                      { path: "src/cli.js", oldText: "a", newText: "b" },
                    ],
                  },
                },
                { callId: "r1", toolId: "list_directory", args: { path: "cases/node" } },
              ],
              reasonCodes: ["scripted_edit_and_inspect"],
            };
          }
          if (turn === 2) {
            expect(request.tools).toContain("record_phase_outcome");
            return {
              text: "",
              toolCalls: [
                {
                  callId: "o1",
                  toolId: "record_phase_outcome",
                  args: {
                    outcome: "complete",
                    summary: "cli updated",
                    unchanged: [
                      { path: "cases/node/old", reason: "already removed" },
                    ],
                  },
                },
              ],
              reasonCodes: ["scripted_outcome"],
            };
          }
          return { text: "Phase finished.", toolCalls: [], reasonCodes: ["scripted_done"] };
        },
      },
      tools: executeViaCallback(async () => ({ ok: true, output: {} })),
    });

    const result = await runtime.start({
      start: {
        message: "fix the legacy root handling crash in src/cli.js",
        turnKind: "continue",
        approvalMode: "never",
        taskList: {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "p5",
              title: "Retire legacy roots",
              status: "active",
              settleOn: "writes",
              write: ["src/cli.js", "cases/node/old"],
            },
          ],
        },
      },
      mode: "agent",
      runId: "ports-phase-outcome",
    });

    expect(result.reasonCodes).toContain("phase_outcome_outcome_accepted");
    expect(result.reasonCodes).toContain("task_settle_advanced");
    expect(result.reasonCodes).not.toContain("turn_loop_open_task_reminder");
  });

  it("bounds every tool-loop model turn with the run's output ceiling", async () => {
    const limits: Array<number | undefined> = [];
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length > 0) {
            limits.push(request.maximumOutputTokens);
          }
          return { text: "Done.", toolCalls: [], reasonCodes: ["scripted_done"] };
        },
      },
      tools: executeViaCallback(async () => ({ ok: true, output: {} })),
    });
    await runtime.start({
      start: {
        message: "fix the crash in src/cli.js",
        turnKind: "continue",
        approvalMode: "never",
      },
      mode: "agent",
      runId: "ports-output-ceiling",
    });
    expect(limits.length).toBeGreaterThan(0);
    for (const limit of limits) {
      expect(limit).toBeGreaterThan(0);
    }
  });
});
