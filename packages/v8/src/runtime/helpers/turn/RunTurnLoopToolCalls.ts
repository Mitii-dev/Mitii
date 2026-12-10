/**
 * Grant-check → hub gate → settle one model turn's tool calls (S11-LOOP).
 */

import type { ToolInvocationRecord } from "../tool-journal";
import { evaluateAfterToolGate } from "./EvaluateAfterToolGate";
import { mapGateVerdictToTurnGate, type TurnLoopHubGate } from "./MapGateVerdictToTurnGate";
import { settleToolCallWithCache } from "./SettleToolCallWithCache";
import {
  extractProcessExitCode,
  formatToolMessageContent,
  previewToolOutput,
  recordToolSummary,
} from "./TurnLoopToolEventHelpers";
import { summarizeToolCall } from "../tool-recovery";
import {
  pushRuntimeToolCompletedEvent,
  pushRuntimeToolStartedEvent,
} from "../events/PushRuntimeModelEvents";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import type { ToolCallCache } from "../store/ToolCallCache";
import type {
  RuntimeModelMessage,
  RuntimeToolCall,
} from "../../ports/RuntimeModelPort";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import { checkToolAgainstGrant } from "../../tools/CheckToolAgainstGrant";
import { classifyToolEffect } from "../../tools/ClassifyToolEffect";
import { isGrantDenyReason } from "../../tools/GrantDenyReasons";
import { applyLivingPlanReviseOnPathDeny } from "../plan/ApplyLivingPlanReviseOnStore";
import type { TurnLoopSketch } from "../../flow/steps/10-TurnLoop";
import { recordRuntimeRestorePoint } from "../restore/RecordRuntimeRestorePoint";
import type { RestorePointWriter } from "../restore/RestorePointWriter";

export type RunTurnLoopToolCallsInput = {
  toolCalls: RuntimeToolCall[];
  grant: GrantSurface;
  runId: string;
  mode?: "ask" | "plan" | "agent";
  route: string | undefined;
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
  journal: ToolInvocationRecord[];
  messages: RuntimeModelMessage[];
  toolSummaries: NonNullable<TurnLoopSketch["toolSummaries"]>;
  denials: string[];
  reasonCodes: string[];
  toolCache: ToolCallCache;
  tools: RuntimeDependencies["tools"];
  enableExtendedGates: boolean;
  sink: RuntimeEventSink | undefined;
  restorePoints?: RestorePointWriter;
};

export type RunTurnLoopToolCallsResult = {
  journal: ToolInvocationRecord[];
  messages: RuntimeModelMessage[];
  gate: TurnLoopHubGate | undefined;
  usedMutationTool: boolean;
  liveToolEvents: boolean;
};

export async function runTurnLoopToolCalls(
  input: RunTurnLoopToolCallsInput,
): Promise<RunTurnLoopToolCallsResult> {
  let journal = input.journal;
  const messages = input.messages;
  const { denials, reasonCodes, toolSummaries, grant, runId, sink } = input;
  let gate: TurnLoopHubGate | undefined;
  let usedMutationTool = false;
  let liveToolEvents = false;

  for (const call of input.toolCalls) {
    const effect = classifyToolEffect(call.toolId);
    if (effect === "mutate") usedMutationTool = true;
    const invocationId = call.callId || `inv_${journal.length + 1}`;
    const summary =
      summarizeToolCall(call.toolId, call.args)?.trim() || undefined;
    if (summary) {
      recordToolSummary(toolSummaries, invocationId, { summary });
    }
    if (sink) {
      liveToolEvents = true;
      pushRuntimeToolStartedEvent(sink, {
        runId,
        callId: invocationId,
        toolName: call.toolId,
        ...(summary ? { summary } : {}),
      });
    }
    const check = checkToolAgainstGrant({
      toolId: call.toolId,
      grant,
      effect,
    });
    if (!check.ok) {
      denials.push(check.reason ?? "tool_not_allowed");
      const denyReason =
        check.reason && isGrantDenyReason(check.reason)
          ? check.reason
          : undefined;
      if (denyReason === "path_out_of_scope") {
        const living = applyLivingPlanReviseOnPathDeny({
          store: input.store,
          args: call.args,
          runId,
          route: input.route,
        });
        if (living) {
          reasonCodes.push(...living.reasonCodes);
        }
      }
      gate = mapGateVerdictToTurnGate(
        evaluateAfterToolGate({
          runId,
          mode: input.mode,
          route: input.route,
          effect,
          grant,
          toolId: call.toolId,
          denyReason,
          enableExtendedGates: input.enableExtendedGates,
        }),
        {
          toolId: call.toolId,
          invocationId,
        },
      );
      const denyPreview = (check.reason ?? "tool_not_allowed").slice(0, 1_000);
      recordToolSummary(toolSummaries, invocationId, {
        summary,
        reasonCode: denyPreview.slice(0, 80),
        outputPreview: denyPreview,
      });
      messages.push({
        role: "tool",
        toolCallId: invocationId,
        content: JSON.stringify({
          ok: false,
          reason: check.reason ?? "tool_not_allowed",
        }),
      });
      if (sink) {
        pushRuntimeToolCompletedEvent(sink, {
          runId,
          callId: invocationId,
          toolName: call.toolId,
          status: "failed",
          ...(summary ? { summary } : {}),
          reasonCode: denyPreview.slice(0, 80),
          outputPreview: denyPreview,
        });
      }
      if (gate) {
        reasonCodes.push(...gate.reasonCodes);
        break;
      }
      continue;
    }

    const hubGate = mapGateVerdictToTurnGate(
      evaluateAfterToolGate({
        runId,
        mode: input.mode,
        route: input.route,
        effect,
        grant,
        toolId: call.toolId,
        needsExternalSideEffectApproval: effect === "external",
        enableExtendedGates: input.enableExtendedGates,
      }),
      {
        toolId: call.toolId,
        invocationId,
      },
    );
    if (hubGate) {
      gate = hubGate;
      reasonCodes.push(...hubGate.reasonCodes);
      messages.push({
        role: "tool",
        toolCallId: invocationId,
        content: JSON.stringify({
          ok: false,
          reason: "pending_approval",
          toolId: call.toolId,
        }),
      });
      input.store.setSlice("pendingMutationApproval", {
        toolId: call.toolId,
        invocationId: hubGate.invocationId,
        args: call.args,
      });
      input.store.setSlice("turnLoopMessages", messages);
      recordToolSummary(toolSummaries, invocationId, {
        summary,
        reasonCode: "pending_approval",
        outputPreview: "pending_approval",
      });
      if (sink) {
        pushRuntimeToolCompletedEvent(sink, {
          runId,
          callId: invocationId,
          toolName: call.toolId,
          status: "skipped",
          ...(summary ? { summary } : {}),
          reasonCode: "pending_approval",
        });
      }
      break;
    }

    const settled = await settleToolCallWithCache({
      journal,
      toolCache: input.toolCache,
      store: input.store,
      toolId: call.toolId,
      args: call.args,
      effect,
      invocationId,
      execute: input.tools
        ? () =>
            input.tools!.execute({
              toolId: call.toolId,
              args: call.args,
              grant,
              invocationId,
            })
        : undefined,
    });
    journal = settled.journal;
    reasonCodes.push(...settled.reasonCodes);
    if (settled.denial) denials.push(settled.denial);
    if (settled.status === "succeeded" && effect === "mutate") {
      await recordRuntimeRestorePoint({
        writer: input.restorePoints,
        runId,
        mode: input.mode,
        output: input.toolCache.get(invocationId)?.output,
        messages,
        store: input.store,
      });
    }

    const cached =
      input.toolCache.get(invocationId) ??
      input.toolCache.getByContent(call.toolId, call.args);
    const toolOk = cached?.ok ?? settled.status === "succeeded";
    const failReason = settled.denial ?? cached?.reasonCode;
    const outputPreview = previewToolOutput(
      cached?.output,
      failReason,
      toolOk,
    );
    const processExitCode = extractProcessExitCode(cached?.output);
    recordToolSummary(toolSummaries, invocationId, {
      summary,
      ...(failReason ? { reasonCode: failReason.slice(0, 80) } : {}),
      ...(outputPreview ? { outputPreview } : {}),
      ...(typeof processExitCode === "number"
        ? { exitCode: processExitCode }
        : {}),
    });
    if (sink) {
      pushRuntimeToolCompletedEvent(sink, {
        runId,
        callId: invocationId,
        toolName: call.toolId,
        status: toolOk ? "succeeded" : "failed",
        ...(summary ? { summary } : {}),
        ...(failReason ? { reasonCode: failReason.slice(0, 80) } : {}),
        ...(outputPreview ? { outputPreview } : {}),
      });
    }
    messages.push({
      role: "tool",
      toolCallId: invocationId,
      content: formatToolMessageContent(cached?.output, {
        ok: toolOk,
        reason: failReason,
        status: settled.status,
      }),
    });
  }

return {
    journal,
    messages,
    gate,
    usedMutationTool,
    liveToolEvents,
  };
}
