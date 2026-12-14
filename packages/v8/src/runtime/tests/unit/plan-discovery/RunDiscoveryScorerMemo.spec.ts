import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../../modules/planning";
import { resolvePlanModeDiscoveryBudget } from "../../../../modules/window-budget";
import { buildReadonlyDiscoveryGrant } from "../../../helpers/plan-discovery/BuildReadonlyDiscoveryGrant";
import { runDiscoveryModelLoop } from "../../../helpers/plan-discovery/RunDiscoveryModelLoop";

describe("discovery progress scorer", () => {
  it("is not re-called when a turn added no new evidence", async () => {
    let modelTurns = 0;
    const llm = {
      capabilities: {},
      async *complete() {
        modelTurns += 1;
        if (modelTurns <= 3) {
          // list-only turns never grow read/search evidence
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: `list_${modelTurns}`,
                name: "directory_tree",
                arguments: `{"path":"root_${modelTurns}"}`,
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield { type: "content_delta" as const, content: "done" };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };
    let scorerCalls = 0;
    const result = await runDiscoveryModelLoop({
      objective: "Plan a change",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Plan a change",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
      llm: llm as never,
      tools: { execute: async () => ({ ok: true, output: ".\n  src/" }) },
      grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
      keepDiggingUntilFloor: true,
      taskSize: "medium",
      assessProgress: async () => {
        scorerCalls += 1;
        return {
          progressPct: 20,
          readyToDraft: false,
          gaps: ["read src"],
          reasonCodes: ["discovery_progress_assess_ok"],
        };
      },
    });
    expect(result.reasonCodes).toContain("discovery_progress_memoized");
    // One real score for the unchanged (empty) evidence, never one per turn.
    expect(scorerCalls).toBeLessThan(modelTurns - 1);
  });

  it("falls back to the numeric floor when the scorer returns nothing usable", async () => {
    let modelTurns = 0;
    const llm = {
      capabilities: {},
      async *complete() {
        modelTurns += 1;
        const reads = [
          `src/a${modelTurns}.ts`,
          `src/b${modelTurns}.ts`,
        ].map((path, index) => ({
          index,
          id: `r_${modelTurns}_${index}`,
          name: "read_file",
          arguments: JSON.stringify({ path }),
        }));
        if (modelTurns <= 3) {
          yield { type: "tool_call_delta" as const, toolCalls: reads };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield { type: "content_delta" as const, content: "done" };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };
    const result = await runDiscoveryModelLoop({
      objective: "Plan a change",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Plan a change",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
      llm: llm as never,
      tools: { execute: async (input: { args: unknown }) => ({ ok: true, output: `body:${JSON.stringify(input.args)}` }) },
      grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
      keepDiggingUntilFloor: true,
      taskSize: "medium",
      assessProgress: async () => ({
        progressPct: 0,
        readyToDraft: false,
        gaps: [],
        scored: false,
        reasonCodes: ["discovery_progress_unscored"],
      }),
    });
    expect(result.reasonCodes).toContain("discovery_progress_unscored");
    expect(result.reasonCodes).not.toContain("discovery_dig_llm_incomplete");
    expect(result.fileReads).toBeGreaterThanOrEqual(2);
  });
});

describe("discovery re-reads", () => {
  it("answers a whole-file re-read of a dig-loop read without calling the tool", async () => {
    const { executeDiscoveryTool } = await import(
      "../../../helpers/plan-discovery/ExecuteDiscoveryTool"
    );
    const { DISCOVERY_DIG_LOOP_READ_REASON } = await import(
      "../../../helpers/plan-discovery/PlanDiscoveryQuality"
    );
    let executed = 0;
    const tools = {
      execute: async () => {
        executed += 1;
        return { ok: true, output: "body" };
      },
    };
    const observation = {
      filesRead: [
        { path: "src/a.ts", reason: DISCOVERY_DIG_LOOP_READ_REASON },
        { path: "src/peek.ts", reason: "peek" },
      ],
    };
    const run = (path: string, extra = "") =>
      executeDiscoveryTool({
        call: {
          id: "c",
          name: "read_file",
          arguments: `{"path":"${path}"${extra}}`,
        } as never,
        tools,
        grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
        invocationId: "i",
        observation: observation as never,
      });
    const repeat = await run("src/a.ts");
    expect(repeat.outputText).toMatch(/already read in full/);
    expect(executed).toBe(0);
    await run("src/a.ts", ',"startLine":50');
    await run("src/peek.ts");
    expect(executed).toBe(2);
  });
});
