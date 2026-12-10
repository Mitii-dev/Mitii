import { packTurnOrBriefcase } from "../../helpers/store/PackTurnOrBriefcase";
import { getOrCreateToolCallCache } from "../../helpers/store/ToolCallCache";
import { evaluateSoftRails } from "../../helpers/rails";
import { countTurnHeartbeats } from "../../helpers/heartbeat/CountTurnHeartbeats";
import type { ToolInvocationRecord } from "../../helpers/tool-journal";
import {
  evaluateOnBudgetGate,
  mapGateVerdictToTurnGate,
  resolveBudgetHardWall,
} from "../../helpers/turn";
import { applyTurnLoopMutationResume } from "../../helpers/turn/ApplyTurnLoopMutationResume";
import { completeWithAbort } from "../../helpers/turn/CompleteWithAbort";
import { resolveMaxPortTurns } from "../../helpers/turn/ResolveMaxPortTurns";
import { forceTurnLoopFinalAnswer } from "../../helpers/turn/ForceTurnLoopFinalAnswer";
import { runTurnLoopToolCalls } from "../../helpers/turn/RunTurnLoopToolCalls";
import { parseRecoveredArgs } from "../../helpers/turn/TurnLoopToolEventHelpers";
import { recoverLeakedToolCallsFromMarkup } from "../../helpers/tool-recovery";
import {
  mergeRuntimeModelUsage,
  pushRuntimeModelStreamEvent,
  pushRuntimeModelTurnEvent,
} from "../../helpers/events/PushRuntimeModelEvents";
import { pushRuntimeProgressEvents } from "../../helpers/events/PushRuntimeProgressEvents";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import type {
  RuntimeModelMessage,
  RuntimeModelUsage,
  RuntimeToolCall,
} from "../../ports/RuntimeModelPort";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import { classifyToolEffect } from "../../tools/ClassifyToolEffect";
import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { CampaignState } from "../../helpers/campaign";
import type { ContextBundleSketch } from "./9-EnrichContext";
import type { RuntimeDecisionSketch } from "./5-Decide";
import type { StepContext } from "./StepContext";
import {
  softMutationNudgeMessage,
  buildForcedMutationNudgeMessage,
} from "../../helpers/loop-rails/mutation-nudge";
import {
  defaultGrantFromDecision,
  type TurnLoopGateSketch,
  type TurnLoopSketch,
} from "./10-TurnLoop";

/** Soft nudge after this many consecutive read-only tool turns on write routes. */
const SOFT_READONLY_TURNS_BEFORE_NUDGE = 3;

/**
 * Step 10 with injected model/tool ports — pack → model → after_tool hub → settle.
 * Mutate / expansion / budget walls go through evaluateGates (S11-LOOP).
 * Conversation accumulates across turns so tool results reach the next model call.
 */
export async function turnLoopWithPorts(
  ctx: StepContext,
  deps: RuntimeDependencies,
  opts?: { grant?: GrantSurface },
): Promise<TurnLoopSketch> {
  if (ctx.store.isCancelling()) {
    const sketch: TurnLoopSketch = {
      cancelled: true,
      packedTools: [],
      softRails: [],
      journal: [],
      denials: [],
      reasonCodes: ["turn_loop_cancelled"],
    };
    ctx.store.setSlice("turnLoop", sketch);
    return sketch;
  }

  const loopStartedAtMs = Date.now();
  const decision = ctx.store.getSlice<RuntimeDecisionSketch>("decision");
  const bundle = ctx.store.getSlice<ContextBundleSketch>("contextBundle");
  const taskList = ctx.store.getSlice<TaskList>("taskList");
  const grant: GrantSurface = opts?.grant ?? defaultGrantFromDecision(decision);
  const runId = ctx.store.getStore().runId;
  const toolCache = getOrCreateToolCallCache(ctx.store);
  const windowTokens =
    (ctx.store.getSlice<{ contextWindowTokens?: number }>("windowPolicy")
      ?.contextWindowTokens as number | undefined) ?? undefined;

  const planArtifact = ctx.store.getSlice<PlanArtifact>("planArtifact");
  const campaignState = ctx.store.getSlice<CampaignState>("campaignState");
  const packed = packTurnOrBriefcase({
    message: ctx.input.message,
    grant,
    decision,
    promptConstruction: deps.promptConstruction,
    contextBundleSummary: bundle?.summary,
    ...(bundle ? { contextBundle: bundle } : {}),
    ...(taskList ? { taskList } : {}),
    contextWindowTokens: windowTokens,
    ...(ctx.input.conversation?.length
      ? { conversation: ctx.input.conversation }
      : {}),
    ...(planArtifact ? { planArtifact } : {}),
    ...(campaignState ? { campaignState } : {}),
  });

  let journal =
    ctx.store.getSlice<ToolInvocationRecord[]>("toolJournal") ?? [];
  const denials: string[] = [];
  const reasonCodes = ["turn_loop_with_ports", ...packed.reasonCodes];
  let assistantText = "";
  let toolCallCount = 0;
  let modelCallCount = 0;
  let loopIterations = 0;
  let usageTotals: RuntimeModelUsage = {};
  let liveModelEvents = false;
  let liveContentDeltas = false;
  let liveToolEvents = false;
  const toolSummaries: NonNullable<TurnLoopSketch["toolSummaries"]> = [];
  let gate: TurnLoopGateSketch | undefined;
  const sink = deps.eventSink;

  if (packed.promptBudget) {
    ctx.store.setSlice("promptBudget", packed.promptBudget);
    if (packed.promptStatus) {
      ctx.store.setSlice("promptStatus", packed.promptStatus);
    }
    const progressRunId =
      (ctx.store.getSlice<string>("runId") as string | undefined) ??
      ctx.input.runId ??
      "runtime";
    pushRuntimeProgressEvents(sink, {
      runId: progressRunId,
      at: new Date().toISOString(),
      phase: "prompt_ready",
      promptBudget: packed.promptBudget,
      ...(packed.promptStatus ? { promptStatus: packed.promptStatus } : {}),
    });
  }

  const maxTurns = resolveMaxPortTurns(
    decision,
    grant,
    ctx.input.explorationDepth,
  );
  const writeCapable =
    grant.maximumWorkspaceEffect === "write" || decision?.route === "execute";
  const packedMessages: RuntimeModelMessage[] = [
    ...(packed.systemPrefix
      ? [{ role: "system" as const, content: packed.systemPrefix }]
      : []),
    ...packed.messages.map((m) => ({
      role: m.role as RuntimeModelMessage["role"],
      content: m.content,
    })),
  ];
  const resumed = applyTurnLoopMutationResume({
    getSlice: (k) => ctx.store.getSlice(k),
    setSlice: (k, v) => ctx.store.setSlice(k, v),
    packedMessages,
  });
  let messages = resumed.messages;
  if (resumed.resumed) reasonCodes.push("turn_loop_resume_after_mutation");

  if (deps.model) {
    let usedMutationTool = false;
    let readonlyToolTurns = 0;
    let softNudged = false;
    const effectiveMaxTurns = writeCapable ? maxTurns + 1 : maxTurns;
    for (let turn = 0; turn < effectiveMaxTurns; turn++) {
      if (ctx.store.isCancelling() || gate) break;
      if (ctx.abortSignal?.aborted || ctx.store.isCancelling()) break;

      if (
        writeCapable &&
        !usedMutationTool &&
        !softNudged &&
        readonlyToolTurns >= SOFT_READONLY_TURNS_BEFORE_NUDGE &&
        turn < maxTurns
      ) {
        messages.push({
          role: "user",
          content: softMutationNudgeMessage(readonlyToolTurns),
        });
        reasonCodes.push("turn_loop_soft_mutation_nudge");
        softNudged = true;
      }

      if (turn === maxTurns) {
        if (assistantText.trim().length > 0) break;
        if (!usedMutationTool) {
          messages.push({
            role: "user",
            content: buildForcedMutationNudgeMessage({}),
          });
          reasonCodes.push("turn_loop_mutation_nudge");
        }
      }

      const response = await completeWithAbort(
        ctx.abortSignal,
        deps.model.complete(
          {
            messages,
            tools: packed.tools,
            systemPrefix: packed.systemPrefix,
          },
          {
            abortSignal: ctx.abortSignal,
            onEvent: (event) => {
              if (!sink) return;
              if (
                event.type === "content_delta" ||
                event.type === "reasoning_delta"
              ) {
                liveContentDeltas = true;
              }
              liveModelEvents = true;
              pushRuntimeModelStreamEvent(sink, { runId, event });
            },
          },
        ),
      );
      modelCallCount += 1;
      loopIterations += 1;
      reasonCodes.push(...response.reasonCodes);
      assistantText = response.text;
      usageTotals = mergeRuntimeModelUsage(usageTotals, response.usage);

      if (sink) {
        liveModelEvents = true;
        pushRuntimeModelTurnEvent(sink, {
          runId,
          turnIndex: turn,
          usage: response.usage,
          finishReason:
            response.finishReason ??
            (response.toolCalls.length > 0 ? "tool_calls" : "stop"),
        });
      }

      let toolCalls = response.toolCalls;
      if (toolCalls.length === 0 && response.text.trim().length > 0) {
        const recovered = recoverLeakedToolCallsFromMarkup({
          content: response.text,
          allowedToolNames: new Set(packed.tools),
        });
        if (recovered.warnings.length > 0) {
          reasonCodes.push(
            ...recovered.warnings.map((w) => `leak_warn_${w.slice(0, 48)}`),
          );
        }
        if (recovered.toolCalls.length > 0) {
          toolCalls = recovered.toolCalls.map(
            (call): RuntimeToolCall => ({
              callId: call.id || `recovered_${journal.length + 1}`,
              toolId: call.name,
              args: parseRecoveredArgs(call.arguments),
            }),
          );
          reasonCodes.push(
            "turn_loop_recovered_leaked_tools",
            `turn_loop_recovered_${toolCalls.length}`,
          );
          assistantText = "";
        }
      }

      if (toolCalls.length === 0) break;

      assistantText = "";
      messages.push({
        role: "assistant",
        content:
          response.text.trim().length > 0
            ? response.text
            : `Calling tools: ${toolCalls.map((c) => c.toolId).join(", ")}`,
        toolCalls,
      });

      if (
        writeCapable &&
        !toolCalls.some((c) => classifyToolEffect(c.toolId) === "mutate")
      ) {
        readonlyToolTurns += 1;
      }

      toolCallCount += toolCalls.length;
      const batch = await runTurnLoopToolCalls({
        toolCalls,
        grant,
        runId,
        mode: ctx.mode,
        route: decision?.route,
        store: ctx.store,
        journal,
        messages,
        toolSummaries,
        denials,
        reasonCodes,
        toolCache,
        tools: deps.tools,
        enableExtendedGates: deps.enableExtendedGates === true,
        sink,
        restorePoints: deps.restorePoints,
      });
      journal = batch.journal;
      messages = batch.messages;
      if (batch.usedMutationTool) usedMutationTool = true;
      if (batch.liveToolEvents) liveToolEvents = true;
      if (batch.gate) {
        gate = batch.gate;
        break;
      }
    }

    if (
      !gate &&
      !ctx.store.isCancelling() &&
      toolCallCount > 0 &&
      assistantText.trim().length === 0
    ) {
      const forced = await forceTurnLoopFinalAnswer({
        model: deps.model,
        messages,
        systemPrefix: packed.systemPrefix,
        writeCapable,
        runId,
        loopIterations,
        usageTotals,
        reasonCodes,
        abortSignal: ctx.abortSignal,
        sink,
      });
      modelCallCount += forced.modelCallCountDelta;
      loopIterations = forced.loopIterations;
      usageTotals = forced.usageTotals;
      assistantText = forced.assistantText;
      if (forced.liveModelEvents) liveModelEvents = true;
      if (forced.liveContentDeltas) liveContentDeltas = true;
    }
  }

  ctx.store.setSlice("toolJournal", journal);
  ctx.store.setSlice("lastAssistantText", assistantText);

  const softRails = evaluateSoftRails({
    repeatedToolCalls: toolCallCount,
    budgetUsedRatio: denials.length > 0 ? 0.5 : 0.1,
    wallTimeSoftMs: deps.wallTimeSoftMs,
    elapsedMs: Date.now() - loopStartedAtMs,
  });

  if (!gate) {
    gate = mapGateVerdictToTurnGate(
      evaluateOnBudgetGate({
        runId,
        mode: ctx.mode,
        route: decision?.route,
        budgetHardWall: resolveBudgetHardWall({
          toolCallCount,
          maxToolCalls: decision?.toolGrant?.limits?.maxToolCalls,
          elapsedMs: Date.now() - loopStartedAtMs,
          wallTimeSoftMs: deps.wallTimeSoftMs,
        }),
        softRails,
      }),
    );
    if (gate) reasonCodes.push(...gate.reasonCodes);
  }

  if (liveModelEvents) reasonCodes.push("runtime_live_model_events");
  if (liveContentDeltas) reasonCodes.push("runtime_live_content_deltas");
  if (liveToolEvents) reasonCodes.push("runtime_live_tool_events");

  const sketch: TurnLoopSketch = {
    cancelled: false,
    packedTools: packed.tools,
    softRails,
    journal,
    denials,
    heartbeats: countTurnHeartbeats({
      startedAtMs: loopStartedAtMs,
      nowMs: Date.now(),
      intervalMs: deps.heartbeatIntervalMs,
    }),
    modelCallCount,
    loopIterations,
    usageTotals,
    liveModelEvents,
    liveContentDeltas,
    liveToolEvents,
    ...(toolSummaries.length > 0 ? { toolSummaries } : {}),
    reasonCodes: [
      ...reasonCodes,
      ...denials.map((d) => `deny_${d}`),
      "turn_loop_hub_gates",
      `turn_loop_max_${maxTurns}`,
      `turn_loop_model_calls_${modelCallCount}`,
    ],
    gate,
  };
  ctx.store.setSlice("turnLoop", sketch);
  return sketch;
}
