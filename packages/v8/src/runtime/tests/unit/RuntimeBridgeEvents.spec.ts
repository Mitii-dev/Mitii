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

type VerifySketch = {
  ranVerify: boolean;
  invalidated: boolean;
  finished: boolean;
  runnerStatus?:
    | "passed"
    | "failed"
    | "skipped"
    | "unavailable"
    | "blocked"
    | "repair_requested"
    | "repair_capped";
  reasonCodes?: string[];
  checks?: { checkId: string; kind: "typecheck"; outcome: "failed"; summary: string }[];
  agentVerifyPassed?: boolean;
  agentVerifyFailed?: boolean;
  agentVerifyUnavailable?: boolean;
  agentVerifyEnvironmentLimited?: boolean;
};

async function verificationEvent(verify: VerifySketch) {
  const handle = createAgentRunHandleFromRuntimeResult({
    schemaVersion: 1,
    runId: "declared-verify",
    status: "completed",
    route: "agent_execute",
    answer: "done",
    verify,
    reasonCodes: ["runtime_start_completed"],
  });
  for await (const event of handle.events) {
    expect(() => runEventSchema.parse(event)).not.toThrow();
    if (event.type === "verification_completed") return event;
  }
  return undefined;
}

describe("declared verify commands in the bridge verdict", () => {
  const base = { ranVerify: true, invalidated: false, finished: true };

  it("reports verified when every declared command passed and the runner had nothing to run", async () => {
    const event = await verificationEvent({
      ...base,
      runnerStatus: "skipped",
      agentVerifyPassed: true,
    });
    expect(event).toMatchObject({
      status: "verified_success",
      reasonCodes: ["checks_passed"],
    });
    expect(event?.warnings).toContain("verify_declared_commands_passed");
  });

  it("stays unverified when only part of the declared commands ran", async () => {
    const event = await verificationEvent({
      ...base,
      agentVerifyUnavailable: true,
    });
    expect(event).toMatchObject({
      status: "implemented_unverified",
      reasonCodes: ["checks_unavailable"],
    });
  });

  it("stays unverified when a declared command failed", async () => {
    const event = await verificationEvent({
      ...base,
      agentVerifyPassed: true,
      agentVerifyFailed: true,
    });
    expect(event).toMatchObject({
      status: "implemented_unverified",
      reasonCodes: ["checks_failed"],
    });
  });

  it("stays unverified when files changed after the declared commands passed", async () => {
    const event = await verificationEvent({
      ...base,
      invalidated: true,
      agentVerifyPassed: true,
    });
    expect(event).toMatchObject({
      status: "implemented_unverified",
      reasonCodes: ["stale_state_risk"],
    });
    expect(event?.warnings).not.toContain("verify_declared_commands_passed");
  });

  it("reports checks_unavailable with an environment warning when a declared command could not run", async () => {
    const event = await verificationEvent({
      ...base,
      runnerStatus: "skipped",
      agentVerifyUnavailable: true,
      agentVerifyEnvironmentLimited: true,
    });
    expect(event).toMatchObject({
      status: "implemented_unverified",
      reasonCodes: ["checks_unavailable"],
    });
    expect(event?.warnings).toContain("verify_environment_limited");
  });

  it("does not override a runner that reported a failure", async () => {
    const event = await verificationEvent({
      ...base,
      runnerStatus: "failed",
      agentVerifyPassed: true,
    });
    expect(event).toMatchObject({
      status: "implemented_unverified",
      reasonCodes: ["checks_failed"],
    });
  });

  it.each(["repair_requested", "repair_capped"] as const)(
    "labels runner %s as checks_failed, never no_applicable_checks",
    async (runnerStatus) => {
      for (const agentVerifyPassed of [undefined, true]) {
        const event = await verificationEvent({
          ...base,
          runnerStatus,
          ...(agentVerifyPassed ? { agentVerifyPassed } : {}),
        });
        expect(event).toMatchObject({
          status: "implemented_unverified",
          reasonCodes: ["checks_failed"],
        });
        expect(event?.reasonCodes).not.toContain("no_applicable_checks");
      }
    },
  );

  it("verifies with a warning when the runner accepted a pre-existing out-of-scope residual", async () => {
    const event = await verificationEvent({
      ...base,
      runnerStatus: "passed",
      agentVerifyPassed: true,
      reasonCodes: ["residual_out_of_scope_preexisting", "checks_passed"],
    });
    expect(event).toMatchObject({
      status: "verified_success",
      reasonCodes: ["checks_passed"],
    });
    expect(event?.warnings).toContain("verify_preexisting_out_of_scope");
    expect(event?.warnings).not.toContain("verify_declared_commands_passed");
  });

  it("clamps long check summaries to the event cap and marks the event truncated", async () => {
    const event = await verificationEvent({
      ...base,
      runnerStatus: "failed",
      checks: [
        { checkId: "tsc", kind: "typecheck", outcome: "failed", summary: "e".repeat(1_200) },
      ],
    });
    expect(event?.checks).toHaveLength(1);
    expect(event?.checks[0]?.summary).toHaveLength(500);
    expect(event?.truncated).toBe(true);
  });
});
