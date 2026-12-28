import { describe, expect, it } from "vitest";

import {
  analyzeRunEvents,
  RUN_EVENTS_NO_ACTIVE_TASK,
  runEventsReportSchema,
} from "./AnalyzeRunEvents";

const line = (value: unknown): string => JSON.stringify(value);
const active = (activeId: string) =>
  line({ kind: "event", type: "task_list_updated", activeId });
const turn = (inputTokens: number, outputTokens: number) =>
  line({ kind: "event", type: "model_turn", inputTokens, outputTokens });
const tool = (status: string, reasonCode?: string) =>
  line({
    kind: "event",
    type: "tool_completed",
    toolName: "x",
    status,
    ...(reasonCode ? { reasonCode } : {}),
  });

describe("analyzeRunEvents", () => {
  it("reports the model and engine build from each run_start", () => {
    const report = analyzeRunEvents([
      line({
        kind: "run_start",
        model: "qwen4-35b-a3b",
        provider: "openai-compatible",
        providerHost: "192.168.1.20:11434",
        engineVersion: "2.12.24",
        engineCommit: "e4a060cdbeef",
        engineDirty: false,
      }),
      line({ kind: "run_start", model: "", engineDirty: "yes" }),
    ]);
    expect(report.runIdentities).toEqual([
      {
        model: "qwen4-35b-a3b",
        provider: "openai-compatible",
        providerHost: "192.168.1.20:11434",
        engineVersion: "2.12.24",
        engineCommit: "e4a060cdbeef",
        engineDirty: false,
      },
      {},
    ]);
  });

  it("attributes model turns and tool outcomes to the active task", () => {
    const report = analyzeRunEvents([
      line({ kind: "run_start" }),
      turn(10, 1),
      active("phase-1"),
      turn(100, 10),
      tool("succeeded"),
      tool("failed", "invalid_arguments"),
      active("phase-2"),
      turn(200, 20),
      tool("skipped", "skipped_idempotent"),
    ]);

    expect(runEventsReportSchema.parse(report)).toEqual(report);
    expect(report.modelCalls).toBe(3);
    expect(report.totalTokens).toBe(341);
    expect(report.invalidArguments).toBe(1);
    expect(report.idempotentSkips).toBe(1);
    expect(report.toolFailuresByReason).toEqual({ invalid_arguments: 1 });
    expect(report.runStarts).toBe(1);
    const byId = Object.fromEntries(report.phases.map((p) => [p.taskId, p]));
    expect(byId[RUN_EVENTS_NO_ACTIVE_TASK]?.modelCalls).toBe(1);
    expect(byId["phase-1"]).toMatchObject({
      modelCalls: 1,
      inputTokens: 100,
      toolCalls: 2,
      failedToolCalls: 1,
    });
    expect(byId["phase-2"]?.skippedToolCalls).toBe(1);
  });

  it("counts a phase that becomes active again as a re-entry", () => {
    const report = analyzeRunEvents([
      active("phase-1"),
      active("phase-2"),
      active("phase-1"),
      active("phase-1"),
    ]);
    expect(report.taskReentries).toBe(1);
    expect(report.phases).toEqual([]);
  });

  it("flags identical tool calls repeated in a loop", () => {
    const testRun = (status = "succeeded") =>
      line({
        kind: "event",
        type: "tool_completed",
        toolName: "run_command",
        summary: 'argv="npm run test"',
        status,
      });
    const report = analyzeRunEvents([
      ...Array.from({ length: 5 }, () => testRun()),
      testRun("failed"),
      line({
        kind: "event",
        type: "tool_completed",
        toolName: "read_file",
        summary: "src/a.ts",
        status: "succeeded",
      }),
      line({
        kind: "event",
        type: "tool_completed",
        toolName: "read_file",
        summary: "src/a.ts",
        status: "succeeded",
      }),
    ]);
    expect(report.repeatedToolCalls).toEqual([
      { toolName: "run_command", summary: 'argv="npm run test"', count: 6 },
    ]);
  });

  it("reports cache hits, request size, compaction, routes, and the verdict", () => {
    const report = analyzeRunEvents([
      line({
        kind: "event",
        type: "decision_made",
        route: "diagnose",
        taskBand: "medium",
        taskSizeSource: "default",
        direction: { primaryTaskIntent: "diagnose", fallback: true, reasonCodes: [] },
      }),
      line({
        kind: "event",
        type: "model_turn",
        inputTokens: 1000,
        outputTokens: 10,
        cacheHitTokens: 700,
        messageCount: 12,
      }),
      line({
        kind: "event",
        type: "model_turn",
        inputTokens: 900,
        outputTokens: 10,
        messageCount: 9,
        compactionStages: ["soft_tool_stubs"],
      }),
      line({
        kind: "event",
        type: "verification_completed",
        status: "implemented_unverified",
        reasonCodes: ["checks_failed"],
        runnerStatus: "passed",
        declaredChecks: [
          { command: "npm run test", outcome: "missing_output", expectedExit: 0 },
        ],
      }),
    ]);
    expect(runEventsReportSchema.parse(report)).toEqual(report);
    expect(report).toMatchObject({
      cacheHitTokens: 700,
      maxMessageCount: 12,
      compactedTurns: 1,
      decisions: [
        {
          route: "diagnose",
          taskBand: "medium",
          taskSizeSource: "default",
          primaryTaskIntent: "diagnose",
          directionFallback: true,
        },
      ],
      verification: {
        status: "implemented_unverified",
        reasonCodes: ["checks_failed"],
        runnerStatus: "passed",
        declaredChecks: ["npm run test → missing_output"],
      },
    });
  });

  it("lists plan drafts the plan gate refused", () => {
    const rejection = {
      reasonCode: "plan_hollow_open_questions",
      qualityCodes: [],
      concreteTargets: 0,
    };
    const report = analyzeRunEvents([
      line({ kind: "event", type: "stage_completed", stage: "plan_ready", planRejection: rejection }),
      line({ kind: "event", type: "stage_completed", stage: "plan_ready" }),
      line({ kind: "event", type: "stage_completed", stage: "discovery" }),
    ]);
    expect(report.planRejections).toEqual([rejection]);
  });

  it("counts suspensions and skips malformed lines", () => {
    const report = analyzeRunEvents([
      "not json",
      "{broken",
      line({ kind: "event", type: "suspended" }),
      "",
    ]);
    expect(report.suspensions).toBe(1);
    expect(report.invalidLineCount).toBe(1);
    expect(report.eventCount).toBe(1);
  });
});
