import { describe, expect, it } from "vitest";

import { composeRuntime } from "../../adapters/compose/ComposeRuntime";
import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import { executeViaCallback } from "../../adapters/tools/ExecuteViaCallback";

const step = (id: string, intent: string, target: string) => ({
  id,
  intent,
  actionSummary: intent,
  targetRefs: [target],
  expectedOutcome: `${intent} done`,
  riskLevel: "low" as const,
});

const approvedPlan: PlanArtifact = {
  schemaVersion: PLANNING_SCHEMA_VERSION,
  objective: "Canonicalize case folders",
  assumptions: [],
  openQuestions: [],
  contextReviewed: [],
  constraints: [],
  risks: [],
  alternatives: [],
  rollback: "Revert layout",
  approvalRequired: true,
  processHintsApplied: [],
  phases: [
    {
      id: "phase-1",
      name: "Freeze the path contract",
      purpose: "Freeze the contract",
      steps: [
        step("phase-1-draft-1", "Phase 1 — Freeze the path contract", "src/paths.js"),
      ],
      dependencies: [],
      successCriteria: [],
    },
    {
      id: "phase-2",
      name: "Retire legacy roots",
      purpose: "Remove legacy roots",
      steps: [
        step("phase-2-draft-1", "Phase 2 — Retire legacy roots", "src/legacy.js"),
      ],
      dependencies: [],
      successCriteria: [],
    },
  ],
  dimensions: {
    scope: "module",
    risk: "low",
    clarity: "clear",
    complexity: "simple",
    changeImpact: ["code"],
  },
  verification: { checks: [], manualQa: [], commands: [] },
};

const scoreAssess = JSON.stringify({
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

describe("replay: multi-phase campaign (phase 2 needs no edit)", () => {
  it("advances phase by phase, re-packs at the boundary, and settles an unchanged phase through the outcome tool", async () => {
    let turn = 0;
    const requestsAfterBoundary: Array<{ roles: string[]; text: string }> = [];
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0 && request.messages.length <= 2) {
            return { text: scoreAssess, toolCalls: [], reasonCodes: ["scripted_assess"] };
          }
          turn += 1;
          if (turn === 1) {
            return {
              text: "",
              toolCalls: [
                {
                  callId: "w1",
                  toolId: "apply_patch",
                  args: {
                    patches: [{ path: "src/paths.js", oldText: "a", newText: "b" }],
                  },
                },
              ],
              reasonCodes: ["scripted_phase1_edit"],
            };
          }
          if (turn === 2) {
            requestsAfterBoundary.push({
              roles: request.messages.map((m) => m.role),
              text: request.messages.map((m) => m.content).join("\n"),
            });
            return {
              text: "",
              toolCalls: [
                { callId: "r2", toolId: "read_file", args: { path: "src/legacy.js" } },
              ],
              reasonCodes: ["scripted_phase2_inspect"],
            };
          }
          if (turn === 3) {
            return {
              text: "",
              toolCalls: [
                {
                  callId: "o2",
                  toolId: "record_phase_outcome",
                  args: {
                    outcome: "complete",
                    summary: "legacy roots already gone",
                    unchanged: [
                      { path: "src/legacy.js", reason: "legacy roots already gone" },
                    ],
                  },
                },
              ],
              reasonCodes: ["scripted_phase2_outcome"],
            };
          }
          return { text: "All phases finished.", toolCalls: [], reasonCodes: ["scripted_done"] };
        },
      },
      tools: executeViaCallback(async ({ toolId }) => ({
        ok: true,
        output:
          toolId === "apply_patch"
            ? { applied: [{ path: "src/paths.js", created: false, bytesWritten: 1 }] }
            : {},
      })),
    });

    const result = await runtime.start({
      start: {
        message: "Continue: finish remaining checklist (2 open)",
        turnKind: "continue",
        approvalMode: "never",
        approvedPlan,
        taskList: {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "phase-1-draft-1",
              title: "Phase 1 — Freeze the path contract",
              status: "active",
              phaseId: "phase-1",
              sourceRef: "phase-1-draft-1",
              settleOn: "writes",
              write: ["src/paths.js"],
            },
          ],
        },
      },
      mode: "agent",
      runId: "replay-campaign",
    });

    expect(result.reasonCodes).toContain("turn_loop_phase_repacked");
    expect(result.reasonCodes).toContain("phase_outcome_outcome_accepted");
    expect(result.reasonCodes).not.toContain("turn_loop_open_task_reminder");
    // The model call right after the phase boundary starts from a fresh pack:
    // no tool traffic from the finished phase is carried forward.
    expect(requestsAfterBoundary).toHaveLength(1);
    expect(requestsAfterBoundary[0]!.roles).not.toContain("tool");
    expect(requestsAfterBoundary[0]!.text).toMatch(/Retire legacy roots/);
  });

  it("keeps only the head of narration that accompanied tool calls in later model calls", async () => {
    let turn = 0;
    let carried: string | undefined;
    const runtime = composeRuntime({
      model: {
        async complete(request) {
          if (request.tools.length === 0 && request.messages.length <= 2) {
            return { text: scoreAssess, toolCalls: [], reasonCodes: ["scripted_assess"] };
          }
          turn += 1;
          if (turn === 1) {
            return {
              text: "x".repeat(3_000),
              toolCalls: [{ callId: "r1", toolId: "read_file", args: { path: "src/a.js" } }],
              reasonCodes: ["scripted_long_narration"],
            };
          }
          carried = request.messages.find(
            (m) => m.role === "assistant" && m.content.startsWith("xxx"),
          )?.content;
          return { text: "done", toolCalls: [], reasonCodes: ["scripted_done"] };
        },
      },
      tools: executeViaCallback(async () => ({ ok: true, output: {} })),
    });
    await runtime.start({
      start: { message: "explain how src/a.js parses arguments" },
      mode: "ask",
      runId: "replay-narration",
    });
    expect(carried).toBeDefined();
    expect(carried!.length).toBeLessThanOrEqual(601);
  });
});
