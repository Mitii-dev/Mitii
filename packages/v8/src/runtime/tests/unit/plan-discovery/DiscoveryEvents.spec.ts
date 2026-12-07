import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../../modules/planning";
import { resolvePlanModeDiscoveryBudget } from "../../../../modules/window-budget";
import { buildReadonlyDiscoveryGrant } from "../../../helpers/plan-discovery/BuildReadonlyDiscoveryGrant";
import { runDiscoveryModelLoop } from "../../../helpers/plan-discovery/RunDiscoveryModelLoop";
import type { RuntimeEventSink } from "../../../helpers/events/RuntimeEventChannel";

describe("discovery live events", () => {
  it("emits tool_started and tool_completed on the event sink", async () => {
    const events: Array<{ type: string; toolName?: string }> = [];
    const sink: RuntimeEventSink = {
      push(event) {
        events.push(event as { type: string; toolName?: string });
      },
    };

    let turn = 0;
    const llm = {
      capabilities: {},
      async *complete() {
        turn += 1;
        if (turn === 1) {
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
          yield {
            type: "completed" as const,
            finishReason: "tool_calls" as const,
          };
          return;
        }
        yield { type: "content_delta" as const, content: "done" };
        yield { type: "completed" as const, finishReason: "stop" as const };
      },
    };

    await runDiscoveryModelLoop({
      objective: "Inspect App.jsx",
      observation: {
        schemaVersion: PLANNING_SCHEMA_VERSION,
        objective: "Inspect App.jsx",
        filesRead: [],
        searchHits: [],
        explicitTargets: [],
        constraints: [],
        verificationHints: [],
        notes: [],
      },
      budget: resolvePlanModeDiscoveryBudget("small", "standard"),
      llm: llm as never,
      tools: {
        execute: async () => ({ ok: true, output: "export default null" }),
      },
      grant: buildReadonlyDiscoveryGrant(),
      toolCalls: 0,
      fileReads: 0,
      searches: 0,
      requireToolsFirst: true,
      eventSink: sink,
      runId: "run_test",
    });

    expect(events.some((e) => e.type === "tool_started" && e.toolName === "read_file")).toBe(
      true,
    );
    expect(
      events.some((e) => e.type === "tool_completed" && e.toolName === "read_file"),
    ).toBe(true);
  });
});
