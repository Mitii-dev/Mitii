import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../../modules/planning";
import { resolvePlanModeDiscoveryBudget } from "../../../../modules/window-budget";
import { buildReadonlyDiscoveryGrant } from "../../../helpers/plan-discovery/BuildReadonlyDiscoveryGrant";
import { runDiscoveryModelLoop } from "../../../helpers/plan-discovery/RunDiscoveryModelLoop";
import { runDiscoveryPass } from "../../../helpers/plan-discovery/RunDiscoveryPass";

describe("runDiscoveryModelLoop", () => {
  it("runs multi-turn tool research before drafting evidence", async () => {
    const calls: string[] = [];
    const llm = {
      capabilities: {},
      async *complete() {
        const turn = calls.length;
        if (turn === 0) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: "c1",
                name: "read_file",
                arguments: '{"path":"src/App.jsx"}',
              },
            ],
          };
          yield { type: "completed" as const, finishReason: "tool_calls" as const };
          return;
        }
        yield { type: "content_delta" as const, content: "Enough evidence." };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };

    const tools = {
      execute: async (input: { toolId: string; args: unknown }) => {
        calls.push(input.toolId);
        return {
          ok: true,
          output: "export default function App(){ return null }",
        };
      },
    };

    const result = await runDiscoveryModelLoop({
      objective: "Plan notes UI in src/App.jsx",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Plan notes UI in src/App.jsx",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("medium", "standard"),
      llm: llm as never,
      tools,
      grant: buildReadonlyDiscoveryGrant({ readPaths: ["."] }),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
    });

    expect(result.modelTurns).toBeGreaterThanOrEqual(1);
    expect(result.fileReads).toBeGreaterThanOrEqual(1);
    expect(result.observation.filesRead.some((f) => f.path === "src/App.jsx")).toBe(
      true,
    );
    expect(result.reasonCodes).toContain("discovery_model_loop_finished");
  });

  it("runDiscoveryPass invokes the model loop when llm+tools are provided", async () => {
    let modelTurns = 0;
    const llm = {
      capabilities: {},
      async *complete() {
        modelTurns += 1;
        if (modelTurns === 1) {
          yield {
            type: "tool_call_delta" as const,
            toolCalls: [
              {
                index: 0,
                id: "c1",
                name: "read_file",
                arguments: '{"path":"src/App.jsx"}',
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
    const tools = {
      execute: async () => ({ ok: true, output: "file body" }),
    };

    const result = await runDiscoveryPass({
      objective: "Notes app in src/App.jsx",
      budget: resolvePlanModeDiscoveryBudget("medium", "wide"),
      tools,
      llm: llm as never,
      preferLiveResearch: true,
      requireQualityFloor: false,
    });

    expect(result.modelTurns ?? 0).toBeGreaterThanOrEqual(1);
    expect(result.reasonCodes).toContain("discovery_model_loop_started");
    expect(result.brief.filesRead.some((f) => f.path === "src/App.jsx")).toBe(
      true,
    );
  });
});
