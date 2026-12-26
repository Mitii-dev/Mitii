import { describe, expect, it } from "vitest";

import { composeRuntime } from "../../adapters/compose/ComposeRuntime";
import { executeViaCallback } from "../../adapters/tools/ExecuteViaCallback";
import type { LlmPort } from "../../../modules/model-gateway";
import { FAKE_CAPABILITIES } from "../../../modules/planning/tests/planningHarness";

const FILES: Record<string, string> = {
  "package.json": '{ "name": "billbuddy", "scripts": { "test": "wdio" } }',
  "README.md": "Run with WDIO_PROFILE=desktop npm test",
  "wdio.desktop.conf.ts": "export const config = { profile: 'desktop' };",
  "test/shared/config/testConfig.ts": "export const profiles = { desktop: {} };",
  "test/shared/config/runProfiles.ts": "export const runProfiles = {};",
};

const planDraft = JSON.stringify({
  objective: "Centralize run profiles",
  steps: [
    {
      phaseHint: "change",
      intent: "Add shared profile definitions",
      actionSummary: "Write test/shared/config/runProfiles.ts",
      targetRefs: ["test/shared/config/runProfiles.ts"],
      expectedOutcome: "Profiles live in config",
    },
    {
      phaseHint: "change",
      intent: "Point WDIO confs at shared config",
      actionSummary: "Read profiles from testConfig in wdio.desktop.conf.ts",
      targetRefs: ["wdio.desktop.conf.ts", "test/shared/config/testConfig.ts"],
      expectedOutcome: "WDIO confs stay thin",
    },
    {
      phaseHint: "verify",
      intent: "Run the declared suite",
      actionSummary: "Run the documented desktop command",
      targetRefs: ["package.json"],
      expectedOutcome: "Suite starts",
    },
  ],
});

const scoreAssess = JSON.stringify({
  schemaVersion: 1,
  primaryTaskIntent: "feature",
  interactionIntent: "plan",
  difficulty: "moderate",
  taskBand: "medium",
  risk: "medium",
  scope: "multi_file",
  planningHint: "visible",
  clarityConfidence: "high",
  askUserSuggested: false,
  reasonCodes: ["scripted_assess"],
});

function planningLlm(): LlmPort {
  let dig = 0;
  const reads = Object.keys(FILES);
  return {
    id: "scripted-planning-llm",
    capabilities: { ...FAKE_CAPABILITIES, supportsTools: true },
    async *complete(request) {
      if (request.tools && request.tools.length > 0) {
        const path = reads[dig];
        dig += 1;
        if (path) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: `dig-${dig}`,
                name: "read_file",
                arguments: JSON.stringify({ path }),
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield {
          type: "content_delta" as const,
          content: JSON.stringify({
            progressPct: 85,
            readyToDraft: true,
            gaps: [],
          }),
        };
        yield { type: "completed" as const, finishReason: "stop" as const };
        return;
      }
      yield { type: "content_delta" as const, content: planDraft };
      yield { type: "completed" as const, finishReason: "stop" as const };
    },
  };
}

describe("approved plan Build campaign", () => {
  it("suspends a visible plan, then Build keeps that plan after four writes", async () => {
    let executeTurn = 0;
    const written: string[] = [];
    const writePaths = [
      "test/shared/config/runProfiles.ts",
      "test/shared/config/testConfig.ts",
      "wdio.desktop.conf.ts",
      "README.md",
    ];
    const runtime = composeRuntime({
      planningLlm: planningLlm(),
      model: {
        async complete(request) {
          if (request.tools.length === 0 && request.messages.length <= 2) {
            return {
              text: scoreAssess,
              toolCalls: [],
              reasonCodes: ["scripted_assess"],
            };
          }
          executeTurn += 1;
          if (executeTurn <= 4) {
            const path = writePaths[executeTurn - 1]!;
            written.push(path);
            return {
              text: "",
              toolCalls: [
                {
                  callId: `w${executeTurn}`,
                  toolId: "apply_patch",
                  args: {
                    patches: [{ path, oldText: "a", newText: "b" }],
                  },
                },
              ],
              reasonCodes: ["scripted_write"],
            };
          }
          return {
            text: "Implemented the approved plan.",
            toolCalls: [],
            reasonCodes: ["scripted_done"],
          };
        },
      },
      tools: executeViaCallback(async ({ toolId, args }) => {
        if (toolId === "apply_patch") {
          const patches = (args as { patches?: Array<{ path: string }> }).patches;
          return {
            ok: true,
            output: {
              applied: (patches ?? []).map((patch) => ({
                path: patch.path,
                created: patch.path.endsWith("runProfiles.ts"),
                bytesWritten: 1,
              })),
            },
          };
        }
        if (toolId === "list_directory") {
          return {
            ok: true,
            output: {
              entries: [
                { name: "package.json", kind: "file" },
                { name: "README.md", kind: "file" },
                { name: "wdio.desktop.conf.ts", kind: "file" },
                { name: "test", kind: "directory" },
              ],
            },
          };
        }
        if (toolId === "glob_files") {
          return { ok: true, output: { matches: Object.keys(FILES) } };
        }
        const path = (args as { path?: string }).path;
        if (toolId === "read_file" && path && FILES[path]) {
          return { ok: true, output: FILES[path] };
        }
        return { ok: true, output: {} };
      }),
    });

    const planned = await runtime.start({
      start: {
        message:
          "Put profile definitions in config so adding a new one does not mean editing WDIO conf every time. Don't rewrite the page-object framework.",
        approvalMode: "never",
      },
      mode: "plan",
      runId: "approved-plan-build",
    });

    expect(planned.status).toBe("suspended");
    expect(planned.gateKind).toBe("plan_approval_required");
    expect(String(planned.plan?.objective ?? "")).toMatch(/profile/i);

    const built = await runtime.resume({
      runId: "approved-plan-build",
      decision: "approve",
      target: "plan",
      message: "Build the approved plan",
      mode: "agent",
      approvalMode: "never",
    });

    expect(String(built.plan?.objective ?? "")).toMatch(/profile/i);
    expect(built.grantProfile).toBe("agent_execute");
    expect(built.taskList?.title).not.toBe("Fast path");
    expect(
      built.taskList?.items.some((item) => item.id === "fast_change"),
    ).toBeFalsy();
    expect(written.length).toBeGreaterThanOrEqual(4);
  });
});
