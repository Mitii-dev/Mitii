/**
 * Grant-check → hub gate → settle one model turn's tool calls (S11-LOOP).
 */

import type { ToolInvocationRecord } from "../tool-journal";
import { evaluateAfterToolGate } from "./EvaluateAfterToolGate";
import { mapGateVerdictToTurnGate, type TurnLoopHubGate } from "./MapGateVerdictToTurnGate";
import { settleToolCallWithCache } from "./SettleToolCallWithCache";
import { emitTaskListProgress } from "../events/EmitTaskListProgress";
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
import { targetsRunCreatedPath } from "./RunCreatedPaths";
import { isPhaseOutcomeToolName } from "../../tools/PhaseOutcomeTool";
import { recordPhaseOutcome } from "../campaign/RecordPhaseOutcome";
import { isGrantDenyReason } from "../../tools/GrantDenyReasons";
import { laterPhaseWritePath } from "../campaign/LaterPhaseWrite";
import { extractChangedPathsFromToolArgs } from "../task/ExtractChangedPathsFromToolArgs";
import { applyLivingPlanReviseOnPathDeny } from "../plan/ApplyLivingPlanReviseOnStore";
import { hardDriftReviewGate } from "../plan/PlanReviewCheckpointFields";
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

/** Tells the model a replay returned the earlier result, not a fresh run. */
const REPEATED_CALL_NOTE =
  "repeat: this exact call already succeeded earlier in this run and the workspace has not changed since; this is that earlier result. Take a different step.";

/** Rejected arguments are fixable: point the model at the listed issues. */
const INVALID_ARGUMENTS_NOTE =
  "arguments rejected before running; fix every item in output.issues and call again with the tool's documented argument shape.";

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
    if (
      call.toolId === "update_todos" ||
      call.toolId === "update_todo" ||
      call.toolId === "update_todo_list" ||
      call.toolId === "task_list_update" ||
      call.toolId === "update_task_list"
    ) {
      denials.push("update_todos_ignored");
      reasonCodes.push("update_todos_ignored");
      messages.push({
        role: "tool",
        toolCallId: call.callId || `inv_${journal.length + 1}`,
        content: JSON.stringify({
          ok: false,
          reason: "update_todos_ignored",
          detail: "Runtime owns progress from evidence.",
        }),
      });
      continue;
    }
    if (isPhaseOutcomeToolName(call.toolId)) {
      const outcomeId = call.callId || `inv_${journal.length + 1}`;
      const outcome = recordPhaseOutcome({
        store: input.store,
        args: call.args,
      });
      reasonCodes.push(...outcome.reasonCodes);
      recordToolSummary(toolSummaries, outcomeId, {
        summary: `${call.toolId} ${outcome.reasonCode}`,
        reasonCode: outcome.reasonCode,
      });
      if (sink) {
        liveToolEvents = true;
        pushRuntimeToolStartedEvent(sink, {
          runId,
          callId: outcomeId,
          toolName: call.toolId,
        });
        pushRuntimeToolCompletedEvent(sink, {
          runId,
          callId: outcomeId,
          toolName: call.toolId,
          status: outcome.ok ? "succeeded" : "failed",
          reasonCode: outcome.reasonCode,
        });
        emitTaskListProgress({ sink, runId, store: input.store });
      }
      messages.push({
        role: "tool",
        toolCallId: outcomeId,
        content: outcome.content,
      });
      continue;
    }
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
    const laterPath =
      effect === "mutate"
        ? laterPhaseWritePath({
            plan: input.store.getSlice("planArtifact"),
            activePhaseId: input.store.getSlice<{ activePhaseId?: string }>(
              "campaignState",
            )?.activePhaseId,
            paths: extractChangedPathsFromToolArgs(call.args),
          })
        : undefined;
    if (check.ok && laterPath) {
      denials.push("later_phase_write");
      reasonCodes.push("later_phase_write_refused");
      const denyPreview = `later_phase_write:${laterPath}`.slice(0, 1_000);
      recordToolSummary(toolSummaries, invocationId, {
        summary,
        reasonCode: "later_phase_write",
        outputPreview: denyPreview,
      });
      messages.push({
        role: "tool",
        toolCallId: invocationId,
        content: JSON.stringify({
          ok: false,
          reason: "later_phase_write",
          path: laterPath,
        }),
      });
      if (sink) {
        pushRuntimeToolCompletedEvent(sink, {
          runId,
          callId: invocationId,
          toolName: call.toolId,
          status: "failed",
          ...(summary ? { summary } : {}),
          reasonCode: "later_phase_write",
          outputPreview: denyPreview,
        });
      }
      continue;
    }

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
      if (denyReason === "path_out_of_scope") {
        const review = hardDriftReviewGate(input.store, {
          toolId: call.toolId,
          invocationId,
        });
        if (review) {
          gate = review;
          reasonCodes.push("gate_plan_hard_drift_review");
        }
      }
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

    const ownScratchDelete = targetsRunCreatedPath(
      input.store,
      call.toolId,
      call.args,
    );
    const hubGate = mapGateVerdictToTurnGate(
      evaluateAfterToolGate({
        runId,
        mode: input.mode,
        route: input.route,
        effect,
        grant,
        toolId: call.toolId,
        runCreatedTarget: ownScratchDelete,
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
              grant: ownScratchDelete
                ? { ...grant, approvalMode: "never" as const }
                : grant,
              invocationId,
            })
        : undefined,
    });
    journal = settled.journal;
    reasonCodes.push(...settled.reasonCodes);
    emitTaskListProgress({
      sink,
      runId,
      store: input.store,
    });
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

    const repeated = settled.status === "skipped_idempotent";
    const cached =
      input.toolCache.get(invocationId) ??
      (repeated && settled.repeatOf
        ? input.toolCache.get(settled.repeatOf)
        : undefined) ??
      input.toolCache.getByContent(call.toolId, call.args);
    const toolOk = repeated
      ? true
      : (cached?.ok ?? settled.status === "succeeded");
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
        ...(repeated
          ? { note: REPEATED_CALL_NOTE }
          : failReason === "invalid_arguments"
            ? { note: INVALID_ARGUMENTS_NOTE }
            : {}),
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
