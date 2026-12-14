import { describe, expect, it } from "vitest";

import { EchoLlmPort } from "../../../modules/model-gateway";
import { completeViaLlmPort } from "../../adapters/model/CompleteViaLlmPort";
import { composeRuntime } from "../../adapters/compose/ComposeRuntime";
import { createAgentRunHandleFromRuntimeResult } from "../../adapters/bridge/AgentRunHandleFromRuntimeResult";
import { runEventSchema } from "../../contracts/host";

describe("runtime bridge events", () => {
  it("emits stage + model events for completed ask with Echo", async () => {
    const runtime = composeRuntime({
      model: completeViaLlmPort(new EchoLlmPort()),
    });
    const shell = await runtime.start({
      start: { message: "what is 2+2 in general?", runId: "ev-1" },
      mode: "ask",
      runId: "ev-1",
    });
    expect(shell.status).toBe("completed");
    expect(shell.answer).toContain("Echo:");
    expect(shell.usage?.modelCalls).toBeGreaterThan(0);

    const handle = createAgentRunHandleFromRuntimeResult(shell);
    const events = [];
    for await (const event of handle.events) {
      events.push(event);
      expect(() => runEventSchema.parse(event)).not.toThrow();
    }

    expect(events.some((e) => e.type === "stage_started")).toBe(true);
    expect(events.some((e) => e.type === "decision_made")).toBe(true);
    expect(events.some((e) => e.type === "model_delta")).toBe(true);
    expect(events.some((e) => e.type === "model_turn")).toBe(true);
    expect(events.some((e) => e.type === "terminal")).toBe(true);
  });

  it("emits tool events when journaled invocations exist", async () => {
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "ev-2",
      status: "completed",
      route: "answer",
      answer: "done",
      usage: { modelCalls: 1, toolCalls: 1, loopIterations: 1 },
      toolInvocations: [
        {
          invocationId: "inv_1",
          toolId: "read_file",
          status: "succeeded",
        },
      ],
      reasonCodes: ["runtime_start_completed"],
    });
    const types: string[] = [];
    for await (const event of handle.events) {
      types.push(event.type);
      expect(() => runEventSchema.parse(event)).not.toThrow();
    }
    expect(types).toContain("tool_started");
    expect(types).toContain("tool_completed");
    expect(types).toContain("model_delta");
  });
  it("surfaces a failed run's explanation as the result error", async () => {
    const failure = {
      code: "approved_command_failed",
      message: "`pnpm test` exited with status 1 after approval.",
    };
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "ev-3",
      status: "failed",
      route: "execute",
      usage: { modelCalls: 0, toolCalls: 1, loopIterations: 0 },
      toolInvocations: [],
      failure,
      reasonCodes: ["approved_command_failed"],
    });
    for await (const event of handle.events) {
      expect(() => runEventSchema.parse(event)).not.toThrow();
    }
    const result = await handle.result;
    expect(result.status).toBe("failed");
    expect(result.error).toEqual(failure);
    expect(result.answer).toBeUndefined();
  });

  it("logs the clarification question itself as the suspension rationale", async () => {
    const question = "Which package should the migration cover?";
    const handle = createAgentRunHandleFromRuntimeResult({
      schemaVersion: 1,
      runId: "ev-4",
      status: "suspended",
      route: "plan",
      gateKind: "clarification_required",
      clarificationPrompt: question,
      usage: { modelCalls: 0, toolCalls: 0, loopIterations: 0 },
      toolInvocations: [],
      reasonCodes: [],
    });
    const suspended = [];
    for await (const event of handle.events) {
      expect(() => runEventSchema.parse(event)).not.toThrow();
      if (event.type === "suspended") suspended.push(event);
    }
    expect(suspended).toHaveLength(1);
    expect(suspended[0]).toMatchObject({
      kind: "clarification_required",
      rationale: question,
    });
  });
});
