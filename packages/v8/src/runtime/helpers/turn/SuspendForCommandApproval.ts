/**
 * Park a tool call for the user's approval, or, when Verify keeps reaching
 * outside the workspace, record the check as environment-limited instead.
 */

import type { TurnLoopSketch } from "../../flow/steps/10-TurnLoop";
import type { RuntimeModelMessage } from "../../ports/RuntimeModelPort";
import type { PolicyException } from "../../tools/CommandPolicyEscalation";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import { pushRuntimeToolCompletedEvent } from "../events/PushRuntimeModelEvents";
import {
  exhaustVerifyApprovalBudget,
  trackVerifyApproval,
  VERIFY_APPROVAL_BUDGET_REASON,
} from "../campaign/VerifyApprovalBudget";
import type { TurnLoopHubGate } from "./MapGateVerdictToTurnGate";
import { recordToolSummary } from "./TurnLoopToolEventHelpers";

export type CommandApprovalCall = {
  risk: string;
  reasonCode: string;
  detail?: string;
  argv: string[];
};

/**
 * Returns the gate when the run suspends for approval, or undefined when the
 * Verify approval budget ran out and the phase was blocked instead.
 */
export function suspendForCommandApproval(input: {
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
  messages: RuntimeModelMessage[];
  toolSummaries: NonNullable<TurnLoopSketch["toolSummaries"]>;
  reasonCodes: string[];
  sink: RuntimeEventSink | undefined;
  runId: string;
  toolId: string;
  invocationId: string;
  summary?: string;
  gate: TurnLoopHubGate;
  /** Codes recorded with the suspend, after the gate's own. */
  suspendReasonCodes: readonly string[];
  /** Tool that runs the call once approved. */
  approvalToolId: string;
  args: unknown;
  commandCall?: CommandApprovalCall;
  policyException?: PolicyException;
}): TurnLoopHubGate | undefined {
  const budget = trackVerifyApproval({ store: input.store, risk: input.commandCall?.risk });
  if (budget.exhausted && budget.taskId) {
    const command = input.commandCall?.argv.join(" ") ?? input.toolId;
    exhaustVerifyApprovalBudget({ store: input.store, taskId: budget.taskId, command });
    input.reasonCodes.push(VERIFY_APPROVAL_BUDGET_REASON);
    input.messages.push({
      role: "tool",
      toolCallId: input.invocationId,
      content: JSON.stringify({
        ok: false,
        reason: VERIFY_APPROVAL_BUDGET_REASON,
        toolId: input.toolId,
        note: "not run: this check needs the machine beyond the workspace; it is recorded as could not run here (environment).",
      }),
    });
    finishSkipped(input, VERIFY_APPROVAL_BUDGET_REASON);
    return undefined;
  }

  input.reasonCodes.push(...input.gate.reasonCodes, ...input.suspendReasonCodes);
  input.messages.push({
    role: "tool",
    toolCallId: input.invocationId,
    content: JSON.stringify({
      ok: false,
      reason: "pending_approval",
      toolId: input.toolId,
    }),
  });
  const commandCall = input.commandCall;
  input.store.setSlice("pendingMutationApproval", {
    toolId: input.approvalToolId,
    invocationId: input.gate.invocationId,
    args: input.args,
    ...(input.policyException ? { policyException: input.policyException } : {}),
    ...(commandCall
      ? {
          commandRisk: {
            risk: commandCall.risk,
            reasonCode: commandCall.reasonCode,
            detail: commandCall.detail,
          },
        }
      : {}),
  });
  input.store.setSlice("turnLoopMessages", input.messages);
  finishSkipped(input, "pending_approval");
  return input.gate;
}

function finishSkipped(
  input: {
    toolSummaries: NonNullable<TurnLoopSketch["toolSummaries"]>;
    sink: RuntimeEventSink | undefined;
    runId: string;
    toolId: string;
    invocationId: string;
    summary?: string;
  },
  reasonCode: string,
): void {
  recordToolSummary(input.toolSummaries, input.invocationId, {
    summary: input.summary,
    reasonCode,
    outputPreview: reasonCode,
  });
  if (input.sink) {
    pushRuntimeToolCompletedEvent(input.sink, {
      runId: input.runId,
      callId: input.invocationId,
      toolName: input.toolId,
      status: "skipped",
      ...(input.summary ? { summary: input.summary } : {}),
      reasonCode,
    });
  }
}
