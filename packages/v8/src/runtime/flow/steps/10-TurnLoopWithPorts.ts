import { buildTurnPack, toPackedMessages } from "../../helpers/turn/BuildTurnPack";
import { getOrCreateToolCallCache } from "../../helpers/store/ToolCallCache";
import { evaluateSoftRails } from "../../helpers/rails";
import { buildTurnLoopSketch } from "../../helpers/turn/BuildTurnLoopSketch";
import type { ToolInvocationRecord } from "../../helpers/tool-journal";
import {
  evaluateOnBudgetGate,
  mapGateVerdictToTurnGate,
  resolveBudgetHardWall,
} from "../../helpers/turn";
import { applyTurnLoopMutationResume } from "../../helpers/turn/ApplyTurnLoopMutationResume";
import { completeWithAbort, isRunAbortError } from "../../helpers/turn/CompleteWithAbort";
import { nextLastTurn, outputLimitField, reasoningBurnNote, type LastTurnOutput } from "../../helpers/turn/TurnOutputLimit";
import { resolveMaxPortTurns, resolvePlanCampaignTurns } from "../../helpers/turn/ResolveMaxPortTurns";
import { forceTurnLoopFinalAnswer } from "../../helpers/turn/ForceTurnLoopFinalAnswer";
import { runTurnLoopToolCalls } from "../../helpers/turn/RunTurnLoopToolCalls";
import { parseRecoveredArgs } from "../../helpers/turn/TurnLoopToolEventHelpers";
import { persistToolJournal, restoreToolSummaries } from "../../helpers/turn/ToolSummariesStore";
import { recoverLeakedToolCallsFromMarkup } from "../../helpers/tool-recovery";
import {
  mergeRuntimeModelUsage,
  pushRuntimeModelStreamEvent,
  pushRuntimeModelTurnEvent,
} from "../../helpers/events/PushRuntimeModelEvents";
import { pushRuntimeProgressEvents } from "../../helpers/events/PushRuntimeProgressEvents";
import { emitTaskListProgress } from "../../helpers/events/EmitTaskListProgress";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import type {
  RuntimeModelUsage,
  RuntimeToolCall,
} from "../../ports/RuntimeModelPort";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import {
  classifyToolEffect,
  mayChangeWorkspace,
} from "../../tools/ClassifyToolEffect";
import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { CampaignState } from "../../helpers/campaign";
import { planOpenTaskReminder } from "../../helpers/campaign/OpenTaskReminder";
import { PHASE_BLOCKER_SLICE } from "../../helpers/campaign/RecordPhaseOutcome";
import { offerTurnLoopTools } from "../../helpers/turn/OfferTurnLoopTools";
import { dropToolCallsWhenClosed } from "../../helpers/turn/DropToolCallsWhenClosed";
import { maybePromoteAfterTurn } from "../../helpers/reliability/MaybePromoteAfterTurn";
import { ensureActivePhaseDetail } from "../../helpers/plan/EnsureActivePhaseDetail";
import { fastPathVerifyPending } from "../../helpers/plan/SeedFastPathDesk";
import type { TaskSizeState } from "../../helpers/reliability/RunReliability";
import {
  currentPackedPhaseId,
  refreshActivePhasePack,
  ensurePhaseAllocation,
  phaseAllocationLimitsFromExecuteBudget,
  planCampaignAllocationLimits,
  pausePhaseAllocation,
  phaseAllocationExhausted,
  recordPhaseAllocation,
  resumePhaseAllocation,
  type PhaseAllocationState,
} from "../../helpers/campaign";
import type { TaskList as TaskListForAllocation } from "../../../modules/task-list";
import { compactTurnLoopMessages } from "../../helpers/compaction/CompactTurnLoopMessages";
import type { SelectedMemoryFact } from "../../helpers/memory/SelectedMemoryFacts";
import type { WindowPolicy } from "../../../modules/window-budget";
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

/**
 * Narration that accompanies tool calls is re-sent on every later call; the
 * tool results carry the facts, so keep only the head of it in history.
 */
const MAX_TOOL_TURN_NARRATION_CHARS = 600;

function clipToolTurnNarration(text: string): string {
  return text.length > MAX_TOOL_TURN_NARRATION_CHARS
    ? `${text.slice(0, MAX_TOOL_TURN_NARRATION_CHARS)}…`
    : text;
}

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
  const grant: GrantSurface = opts?.grant ?? defaultGrantFromDecision(decision);
  const runId = ctx.store.getStore().runId;
  const toolCache = getOrCreateToolCallCache(ctx.store);

  await ensureActivePhaseDetail(ctx);
  const planArtifact = ctx.store.getSlice<PlanArtifact>("planArtifact");
  let packed = buildTurnPack({ ctx, deps, grant, decision });

  let journal =
    ctx.store.getSlice<ToolInvocationRecord[]>("toolJournal") ?? [];
  const denials: string[] = [];
  const reasonCodes = ["turn_loop_with_ports", ...packed.reasonCodes];
  let assistantText = "";
  let toolCallCount = 0;
  let modelCallCount = 0;
  let loopIterations = 0;
  let usageTotals: RuntimeModelUsage = {};
  let lastTurn: LastTurnOutput = {};
  let liveModelEvents = false;
  let liveContentDeltas = false;
  let liveToolEvents = false;
  const toolSummaries: NonNullable<TurnLoopSketch["toolSummaries"]> = restoreToolSummaries(ctx.store);
  let gate: TurnLoopGateSketch | undefined;
  const sink = deps.eventSink;
  emitTaskListProgress({ sink, runId, store: ctx.store });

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

  const baseTurns = resolveMaxPortTurns(
    decision,
    grant,
    ctx.input.explorationDepth,
  );
  const maxTurns =
    planArtifact && planArtifact.phases.length > 0
      ? resolvePlanCampaignTurns({
          baseTurns,
          phaseCount: planArtifact.phases.length,
        })
      : baseTurns;
  if (maxTurns !== baseTurns) {
    reasonCodes.push("turn_loop_plan_campaign");
  }
  const writeCapable =
    grant.maximumWorkspaceEffect === "write" || decision?.route === "execute";
  const packedMessages = toPackedMessages(packed);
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
    let packedPhaseId = currentPackedPhaseId(ctx.store);
    const effectiveMaxTurns = writeCapable ? maxTurns + 1 : maxTurns;
    try {
      for (let turn = 0; turn < effectiveMaxTurns; turn++) {
      if (gate || ctx.abortSignal?.aborted || ctx.store.isCancelling()) break;

      const compacted = compactTurnLoopMessages({
        messages,
        windowPolicy: ctx.store.getSlice<WindowPolicy>("windowPolicy"),
        memoryFacts:
          ctx.store.getSlice<SelectedMemoryFact[]>("selectedMemoryFacts") ??
          [],
      });
      if (compacted.compacted) {
        messages = compacted.messages;
        reasonCodes.push("turn_loop_compacted");
      }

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

      const turnTools = offerTurnLoopTools({
        packedTools: packed.tools,
        writeCapable,
        taskList: ctx.store.getSlice<TaskList>("taskList"),
        planningDepth: decision?.planningDepth,
        taskSize: ctx.store.getSlice<TaskSizeState>("taskSize"),
      });
      const response = await completeWithAbort(
        ctx.abortSignal,
        deps.model.complete(
          {
            messages,
            tools: turnTools,
            systemPrefix: packed.systemPrefix,
            ...outputLimitField(packed.promptBudget, lastTurn),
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
      const allocationPhaseId =
        ctx.store.getSlice<CampaignState>("campaignState")?.activePhaseId ??
        "ask";
      let allocation = ensurePhaseAllocation({
        current: ctx.store.getSlice<PhaseAllocationState>("phaseAllocation"),
        phaseId: allocationPhaseId,
        limits: (planArtifact
          ? planCampaignAllocationLimits
          : phaseAllocationLimitsFromExecuteBudget)({
          executeBudget: planArtifact
            ? ctx.store.getSlice<{
                executeBudget?: { maxModelCalls?: number; maxToolCalls?: number };
              }>("windowBand")?.executeBudget
            : undefined,
          run: ctx.store.getSlice<{
            run?: { maxModelCalls?: number; maxToolCalls?: number };
          }>("windowPolicy")?.run,
          grant: decision?.toolGrant?.limits,
        }),
      });
      allocation = recordPhaseAllocation(allocation, {
        modelCalls: 1,
        loopIterations: 1,
      });
      ctx.store.setSlice("phaseAllocation", allocation);
      reasonCodes.push(...response.reasonCodes);
      assistantText = response.text;
      usageTotals = mergeRuntimeModelUsage(usageTotals, response.usage);
      lastTurn = nextLastTurn(lastTurn, response);

      if (sink) {
        liveModelEvents = true;
        pushRuntimeModelTurnEvent(sink, {
          runId,
          turnIndex: turn,
          messageCount: messages.length, compaction: compacted,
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
          allowedToolNames: new Set(turnTools),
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
      toolCalls = dropToolCallsWhenClosed({ taskList: ctx.store.getSlice<TaskList>("taskList"), toolCalls, reasonCodes });

      if (toolCalls.length === 0) {
        const reminder = planOpenTaskReminder({
          store: ctx.store,
          writeCapable,
          assistantText: response.text,
        });
        if (reminder) {
          messages.push(...reminder, ...reasoningBurnNote(lastTurn));
          reasonCodes.push("turn_loop_open_task_reminder");
          assistantText = "";
          continue;
        }
        if (fastPathVerifyPending(ctx.store.getSlice<TaskList>("taskList"))) {
          reasonCodes.push(
            ...(await maybePromoteAfterTurn({
              ctx,
              modelCalls: modelCallCount,
              finishAttempted: true,
            })),
          );
          messages.push({
            role: "user",
            content:
              "Verify is still open. Run the declared verify command before finishing.",
          });
          continue;
        }
        break;
      }

      assistantText = "";
      messages.push({
        role: "assistant",
        content:
          response.text.trim().length > 0
            ? clipToolTurnNarration(response.text)
            : `Calling tools: ${toolCalls.map((c) => c.toolId).join(", ")}`,
        toolCalls,
      });

      if (
        writeCapable &&
        !toolCalls.some((c) => mayChangeWorkspace(classifyToolEffect(c.toolId)))
      ) {
        readonlyToolTurns += 1;
      }

      toolCallCount += toolCalls.length;
      {
        const currentAllocation =
          ctx.store.getSlice<PhaseAllocationState>("phaseAllocation");
        if (currentAllocation) {
          ctx.store.setSlice(
            "phaseAllocation",
            recordPhaseAllocation(currentAllocation, {
              toolCalls: toolCalls.length,
            }),
          );
        }
      }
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
        abortSignal: ctx.abortSignal,
        workspaceRoot: ctx.input.host?.cwd,
      });
      journal = batch.journal;
      messages = batch.messages;
      reasonCodes.push(
        ...(await maybePromoteAfterTurn({ ctx, modelCalls: modelCallCount })),
      );
      if (ctx.store.getSlice(PHASE_BLOCKER_SLICE)) {
        reasonCodes.push("turn_loop_phase_blocked");
        break;
      }
      reasonCodes.push(...(await ensureActivePhaseDetail(ctx)));
      const refreshed = refreshActivePhasePack({
        store: ctx.store,
        packedPhaseId,
        savedPlanPath:
          ctx.input.savedPlanPath ??
          ctx.store.getSlice<string>("savedPlanPath"),
      });
      if (refreshed) {
        // A finished phase's reads and tool traffic are not the next phase's
        // context: its outcome lives in the phase notebook. Re-pack from the
        // live store (what a fresh segment gets) instead of appending.
        packed = buildTurnPack({ ctx, deps, grant, decision });
        messages = toPackedMessages(packed);
        messages.push({
          role: "user",
          content: messages.some((m) => m.content.includes(refreshed.phaseId))
            ? "Continue the active phase now."
            : refreshed.content,
        });
        packedPhaseId = refreshed.phaseId;
        reasonCodes.push(
          "turn_loop_phase_pack_refreshed",
          "turn_loop_phase_repacked",
        );
      }
      if (batch.usedMutationTool) usedMutationTool = true;
      if (batch.liveToolEvents) liveToolEvents = true;
      if (batch.gate) {
        gate = batch.gate;
        break;
      }
      const liveAllocation =
        ctx.store.getSlice<PhaseAllocationState>("phaseAllocation");
      const liveList = ctx.store.getSlice<TaskListForAllocation>("taskList");
      const phaseOpen = Boolean(
        liveList?.items.some(
          (item) => item.status === "pending" || item.status === "active",
        ),
      );
      if (
        liveAllocation &&
        phaseOpen &&
        phaseAllocationExhausted(liveAllocation)
      ) {
        // Plan campaigns keep executing phase by phase. Refresh the phase
        // allocation in-loop instead of stopping for Continue.
        const autoResumes =
          ctx.store.getSlice<number>("phaseAllocationAutoResumes") ?? 0;
        const maxAutoResumes = Math.max(
          2,
          (planArtifact?.phases.length ?? 1) * 2,
        );
        if (writeCapable && planArtifact && autoResumes < maxAutoResumes) {
          ctx.store.setSlice(
            "phaseAllocation",
            resumePhaseAllocation(liveAllocation),
          );
          ctx.store.setSlice("phaseStatus", "running");
          ctx.store.setSlice("phaseAllocationAutoResumes", autoResumes + 1);
          messages.push({
            role: "user",
            content:
              "Phase allocation refreshed. Continue the active phase until it is done, then advance.",
          });
          reasonCodes.push("turn_loop_phase_allocation_refreshed");
          emitTaskListProgress({ sink, runId, store: ctx.store });
          continue;
        }
        ctx.store.setSlice(
          "phaseAllocation",
          pausePhaseAllocation(liveAllocation),
        );
        ctx.store.setSlice("phaseStatus", "paused");
        emitTaskListProgress({ sink, runId, store: ctx.store });
        gate = {
          status: "suspended",
          kind: "continue_required",
          reasonCodes: ["gate_continue_phase_allocation"],
        };
        reasonCodes.push("gate_continue_phase_allocation");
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
    } catch (error) {
      if (!(ctx.abortSignal?.aborted || isRunAbortError(error))) throw error;
      reasonCodes.push("turn_loop_cancelled");
    }
  }

  persistToolJournal(ctx.store, journal, toolSummaries);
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

  const sketch = buildTurnLoopSketch({
    packedTools: packed.tools,
    softRails,
    journal,
    denials,
    reasonCodes,
    loopStartedAtMs,
    heartbeatIntervalMs: deps.heartbeatIntervalMs,
    modelCallCount,
    loopIterations,
    usageTotals,
    liveModelEvents,
    liveContentDeltas,
    liveToolEvents,
    toolSummaries,
    gate,
    maxTurns,
  });
  ctx.store.setSlice("turnLoop", sketch);
  return sketch;
}
