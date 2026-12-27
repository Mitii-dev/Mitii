import { describe, expect, it } from "vitest";

import { composeRuntime } from "../../../adapters/compose/ComposeRuntime";
import { executeViaCallback } from "../../../adapters/tools/ExecuteViaCallback";
import { runEventSchema, type RunEvent } from "../../../contracts/host";

function scriptedRuntime(ballot: string) {
  return composeRuntime({
    model: {
      async complete(request) {
        if (request.tools.length === 0) {
          return { text: ballot, toolCalls: [], reasonCodes: ["scripted_assess"] };
        }
        if (request.messages.some((m) => m.role === "tool")) {
          return {
            text: "patched",
            toolCalls: [],
            reasonCodes: ["scripted_done"],
            usage: { inputTokens: 120, outputTokens: 4 },
          };
        }
        return {
          text: "",
          toolCalls: [{ callId: "c1", toolId: "apply_patch", args: { path: "a.ts" } }],
          reasonCodes: ["scripted_mutate"],
          usage: { inputTokens: 100, outputTokens: 8 },
        };
      },
    },
    tools: executeViaCallback(async () => ({ ok: true, output: {} })),
  });
}

async function runAndCollect(ballot: string): Promise<RunEvent[]> {
  const events: RunEvent[] = [];
  await scriptedRuntime(ballot).start({
    start: { message: "update src/a.ts", approvalMode: "never" },
    mode: "agent",
    runId: "live-diag",
    eventSink: { push: (event) => events.push(event) },
  });
  return events;
}

describe("live run diagnostics events", () => {
  it("stamps the routing vote on decision_made and the request size on model_turn", async () => {
    const events = await runAndCollect(
      JSON.stringify({
        schemaVersion: 1,
        primaryTaskIntent: "feature",
        interactionIntent: "act",
        difficulty: "simple",
        taskBand: "small",
        risk: "low",
        scope: "single_location",
        planningHint: "none",
        clarityConfidence: "high",
        askUserSuggested: false,
        reasonCodes: ["scripted_assess"],
      }),
    );
    for (const event of events) {
      expect(() => runEventSchema.parse(event)).not.toThrow();
    }
    const decided = events.find((e) => e.type === "decision_made");
    expect(decided).toMatchObject({
      direction: { primaryTaskIntent: "feature", interactionIntent: "act", fallback: false },
    });
    const turns = events.filter((e) => e.type === "model_turn");
    expect(turns.length).toBeGreaterThan(0);
    for (const turn of turns) {
      expect(turn).toHaveProperty("messageCount");
      expect((turn as { messageCount: number }).messageCount).toBeGreaterThan(0);
    }
  });

  it("marks the vote as a fallback when the ballot cannot be read", async () => {
    const events = await runAndCollect("not a ballot");
    const decided = events.find((e) => e.type === "decision_made");
    expect(decided).toMatchObject({ direction: { fallback: true } });
    expect(
      (decided as { direction: { reasonCodes: string[] } }).direction.reasonCodes,
    ).toContain("assess_llm_fallback_deterministic");
  });
});
