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
