import type { AgentRunResult, RunEvent } from "../../contracts/host";
import type { RuntimeRunResult } from "../../contracts/output/RuntimeRunResult";
import { RUNNER_REASON_CODES_MAX } from "../../contracts/host/output/RunEventDiagnostics";
import { classifyToolEffect } from "../../tools/ClassifyToolEffect";
import {
  agentOutcomeFromVerifyFlags,
  resolveRunVerifyVerdict,
} from "../../helpers/verify/ResolveRunVerifyVerdict";

const VERIFICATION_EVENT_CHECK_SUMMARY_MAX = 500;

export type RuntimeBridgeSkipPhase =
  | "decided"
  | "context_ready"
  | "prompt_ready"
  | "verifying"
  | "model"
  | "tools";

/** Build a host-facing RunEvent sequence from a finished RuntimeRunResult. */
export function buildRuntimeBridgeEvents(params: {
  runtime: RuntimeRunResult;
  result: AgentRunResult;
  at: string;
  /** Phases already streamed live during the pump. */
  skipPhases?: RuntimeBridgeSkipPhase[];
}): RunEvent[] {
  const { runtime, result, at } = params;
  const skip = new Set(params.skipPhases ?? []);
  const codes = new Set(runtime.reasonCodes ?? []);
  // Only suppress the late content paste when deltas actually streamed.
  // model_turn alone (buffered providers) must still get a content paste.
  const skipContentPaste =
    skip.has("model") || codes.has("runtime_live_content_deltas");
  const skipModelTurn =
    skip.has("model") || codes.has("runtime_live_model_events");
  const skipTools =
    skip.has("tools") || codes.has("runtime_live_tool_events");
  const runId = runtime.runId;
  const events: RunEvent[] = [];

  if (!skip.has("decided")) {
    events.push(
      {
        type: "stage_started",
        runId,
        stage: "decided",
        at,
      },
      {
        type: "decision_made",
        runId,
        route: result.route ?? "direct_answer",
        runDisposition:
          result.status === "suspended" &&
          result.suspension?.kind === "clarification_required"
            ? "clarification_required"
            : "continue",
        ...(runtime.plateId ? { plateId: runtime.plateId } : {}),
        ...(result.planningDepth ? { planningDepth: result.planningDepth } : {}),
        ...(runtime.planGate ? { planGate: runtime.planGate } : {}),
        ...(runtime.taskBand ? { taskBand: runtime.taskBand } : {}),
        ...(runtime.taskSizeSource
          ? { taskSizeSource: runtime.taskSizeSource }
          : {}),
        at,
      },
      {
        type: "stage_completed",
        runId,
        stage: "decided",
        at,
      },
    );
  }

  if (runtime.mcpServerIds && runtime.mcpServerIds.length > 0) {
    events.push({
      type: "warning",
      runId,
      message: `MCP attached: ${runtime.mcpServerIds.join(",")}`,
      code: "mcp_attach",
      data: { count: runtime.mcpServerIds.length },
      at,
    });
  }

  if (runtime.context && !skip.has("context_ready")) {
    events.push({
      type: "context_ready",
      runId,
      stateToken: `ctx:${runId}`,
      blockCount: runtime.context.blockCount,
      retrievedCandidates: runtime.context.focusPathCount,
      selectedItems: runtime.context.focusPathCount,
      droppedBlocks: 0,
      status: "ready",
      at,
    });
  }

  if (runtime.prompt && !skip.has("prompt_ready")) {
    events.push({
      type: "prompt_ready",
      runId,
      status: runtime.prompt.status,
      totalOmittedTokens: 0,
      totalTruncatedTokens: 0,
      at,
    });
  }

  if (runtime.grantProfile) {
    const effect =
      runtime.grantProfile === "agent_execute"
        ? "write"
        : runtime.grantProfile === "research" ||
            runtime.grantProfile === "readonly"
          ? "read"
          : "none";
    const approvalFromCodes = [...codes]
      .find((c) => c.startsWith("grant_approval_"))
      ?.slice("grant_approval_".length);
    const approval =
      approvalFromCodes === "never" ||
      approvalFromCodes === "when_required" ||
      approvalFromCodes === "every_mutation"
        ? approvalFromCodes
        : runtime.grantProfile === "agent_execute"
          ? "when_required"
          : "never";
    events.push({
      type: "grant_narrowed",
      runId,
      maximumWorkspaceEffect: effect,
      approvalMode: approval,
      pathScopes: [],
      reasonCodes: [
        `grant_${runtime.grantProfile}`,
        `grant_approval_${approval}`,
      ],
      at,
    });
  }

  if (!skipTools) {
    for (const tool of runtime.toolInvocations ?? []) {
      const summary =
        typeof tool.summary === "string" && tool.summary.trim().length > 0
          ? tool.summary.trim().slice(0, 500)
          : undefined;
      const reasonCode =
        typeof tool.reasonCode === "string" && tool.reasonCode.trim().length > 0
          ? tool.reasonCode.trim().slice(0, 80)
          : undefined;
      const outputPreview =
        typeof tool.outputPreview === "string" &&
        tool.outputPreview.trim().length > 0
          ? tool.outputPreview.trim().slice(0, 1_000)
          : undefined;
      events.push({
        type: "tool_started",
        runId,
        callId: tool.invocationId,
        toolName: tool.toolId,
        effect: classifyToolEffect(tool.toolId),
        ...(summary ? { summary } : {}),
        at,
      });
      events.push({
        type: "tool_completed",
        runId,
        callId: tool.invocationId,
        toolName: tool.toolId,
        effect: classifyToolEffect(tool.toolId),
        status: tool.status,
        ...(summary ? { summary } : {}),
        ...(reasonCode ? { reasonCode } : {}),
        ...(outputPreview ? { outputPreview } : {}),
        at,
      });
    }
  }

  const heartbeats = runtime.usage?.heartbeats ?? 0;
  if (heartbeats > 0) {
    events.push({
      type: "warning",
      runId,
      message: `Runtime heartbeat x${heartbeats}`,
      code: "heartbeat",
      data: { count: heartbeats },
      at,
    });
  }

  const answer = runtime.answer?.trim();
  if (answer && result.status === "completed" && !skipContentPaste) {
    events.push({
      type: "model_delta",
      runId,
      kind: "content",
      preview: answer.slice(0, 500),
      at,
    });
  }
  if (answer && result.status === "completed" && !skipModelTurn) {
    events.push({
      type: "model_turn",
      runId,
      turnIndex: Math.max(0, (runtime.usage?.modelCalls ?? 1) - 1),
      finishReason: "stop",
      ...(typeof runtime.usage?.inputTokens === "number"
        ? { inputTokens: runtime.usage.inputTokens }
        : {}),
      ...(typeof runtime.usage?.outputTokens === "number"
        ? { outputTokens: runtime.usage.outputTokens }
        : {}),
      ...(typeof runtime.usage?.cacheHitTokens === "number"
        ? { cacheHitTokens: runtime.usage.cacheHitTokens }
        : {}),
      ...(typeof runtime.usage?.cacheMissTokens === "number"
        ? { cacheMissTokens: runtime.usage.cacheMissTokens }
        : {}),
      at,
    });
  }

  if (runtime.memoryCommit?.committed) {
    events.push({
      type: "memory_ready",
      runId,
      selectedCount: runtime.memoryCommit.factCount,
      omittedCount: 0,
      status: "committed",
      at,
    });
  }

  const verify = runtime.verify;
  if (verify?.ranVerify) {
    if (!skip.has("verifying")) {
      events.push({
        type: "stage_started",
        runId,
        stage: "verifying",
        at,
      });
    }
    const runnerStatus = verify.runnerStatus;
    const hollowInline =
      Array.isArray(verify.reasonCodes) &&
      verify.reasonCodes.includes("verification_runner_inline");
    const agentOutcome = agentOutcomeFromVerifyFlags(verify);
    const verdict = resolveRunVerifyVerdict({
      ...(runnerStatus ? { runnerStatus } : {}),
      ...(agentOutcome ? { agentOutcome } : {}),
      invalidated: verify.invalidated,
      hollowInline,
    });
    const preexistingOutOfScope =
      verify.reasonCodes?.includes("residual_out_of_scope_preexisting") === true;
    const checks = (verify.checks ?? []).map((check) => ({
      checkId: check.checkId,
      kind: check.kind,
      outcome: check.outcome,
      summary: check.summary.slice(0, VERIFICATION_EVENT_CHECK_SUMMARY_MAX),
    }));
    const checksTruncated = (verify.checks ?? []).some(
      (check) => check.summary.length > VERIFICATION_EVENT_CHECK_SUMMARY_MAX,
    );
    events.push({
      type: "verification_completed",
      runId,
      status: verdict.status,
      reasonCodes: [...verdict.reasonCodes],
      checks,
      diagnostics: [],
      ...(checksTruncated ? { truncated: true } : {}),
      warnings: [
        ...(verify.invalidated ? ["verify_invalidated_after_mutate"] : []),
        ...(hollowInline ? ["verify_inline_stub_no_checks"] : []),
        ...(verify.agentVerifyEnvironmentLimited === true
          ? ["verify_environment_limited"]
          : []),
        ...(verdict.declaredStandIn ? ["verify_declared_commands_passed"] : []),
        ...(preexistingOutOfScope ? ["verify_preexisting_out_of_scope"] : []),
        ...(runnerStatus === "unavailable"
          ? ["verification_runner_unavailable"]
          : []),
        ...((verify.checksRun?.length ?? 0) > 0
          ? [`verify_checks:${verify.checksRun!.slice(0, 8).join(",")}`]
          : []),
      ],
      ...(runnerStatus ? { runnerStatus } : {}),
      ...(verify.reasonCodes?.length
        ? {
            runnerReasonCodes: verify.reasonCodes
              .slice(0, RUNNER_REASON_CODES_MAX)
              .map((code) => code.slice(0, 80)),
          }
        : {}),
      ...(verify.declaredChecks?.length
        ? { declaredChecks: verify.declaredChecks }
        : {}),
      at,
    });
    events.push({
      type: "stage_completed",
      runId,
      stage: "verifying",
      at,
    });
    if (verify.invalidated) {
      events.push({
        type: "warning",
        runId,
        message: "Verify fingerprint changed after mutate journal advanced",
        code: "verify_invalidated_after_mutate",
        stage: "verifying",
        at,
      });
    }
  }

  if (runtime.planFresh === false) {
    events.push({
      type: "warning",
      runId,
      message: "Approved plan fingerprint does not match Store",
      code: "plan_stale",
      at,
    });
  }

  if (runtime.handoff) {
    events.push({
      type: "warning",
      runId,
      message: runtime.handoff.reason,
      code: "task_handoff",
      data: {
        ...(runtime.handoff.fromTaskId
          ? { fromTaskId: runtime.handoff.fromTaskId }
          : {}),
        ...(runtime.handoff.toTaskId
          ? { toTaskId: runtime.handoff.toTaskId }
          : {}),
      },
      at,
    });
  }

  if (result.status === "suspended" && result.suspension) {
    events.push({
      type: "suspended",
      runId,
      kind: result.suspension.kind,
      rationale: result.suspension.rationale,
      at,
    });
  }

  events.push({
    type: "terminal",
    runId,
    status: result.status,
    result,
    at,
  });

  return events;
}
