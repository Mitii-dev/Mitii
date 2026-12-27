import { runtimeStartInputSchema } from "../contracts/input/RuntimeStartInput";
import type { RuntimeStartInput } from "../contracts/input/RuntimeStartInput";
import type { RuntimeRunResult } from "../contracts/output/RuntimeRunResult";
import { runtimeRunResultSchema } from "../contracts/output/RuntimeRunResult";
import type { TaskDirectionAssessment } from "../contracts/assess/TaskDirectionAssessment";
import { admitAutomationStart } from "../helpers/admission";
import { saveRuntimeSessionCarry } from "../helpers/checkpoint/SaveRuntimeSessionCarry";
import {
  deriveEndingPosture,
  loadDialogueContinuity,
  mergeHistoryContinuity,
  saveDialogueContinuity,
} from "../helpers/continuity";
import { maybeSaveHeartbeatCheckpoint } from "../helpers/heartbeat/SaveHeartbeatCheckpoint";
import { assembleRuntimeParityFields } from "../helpers/parity/AssembleRuntimeParityFields";
import { assembleRuntimeStartResult } from "../helpers/parity/AssembleRuntimeStartResult";
import { instrumentLlmPortForModelTurns } from "../adapters/model/InstrumentLlmPortForModelTurns";
import {
  bindAbortToLlmPort,
  bindAbortToModelPort,
} from "../adapters/model/BindAbortToModelPorts";
import { pushRuntimeProgressEvents } from "../helpers/events/PushRuntimeProgressEvents";
import type { RuntimeEventSink } from "../helpers/events/RuntimeEventChannel";
import { mergeRuntimeModelUsage } from "../helpers/events/PushRuntimeModelEvents";
import type { StoreSnapshot } from "../helpers/store/StoreSnapshot";
import { buildRuntimeUsageSketch } from "../helpers/usage/BuildRuntimeUsageSketch";
import type { RuntimeModelUsage } from "../ports/RuntimeModelPort";
import { runThroughTurnLoop } from "./RunThroughTurnLoop";
import { dispatchStartMetaCommand } from "../helpers/session-control/DispatchStartMetaCommand";
import { selectedMemoryFactsFromItems } from "../helpers/memory/SelectedMemoryFacts";
import type { RuntimeDecisionSketch } from "./steps/5-Decide";
import { stampRunReliability } from "../helpers/reliability/StampRunReliability";
import { promoteAfterObjectiveFail } from "../helpers/reliability/PromoteAfterObjectiveFail";
import {
  describeObjectiveFailure,
  type ObjectiveVerifyCheck,
} from "../helpers/verify/ObjectiveVerifyChecks";
import type { ContextBundleSketch } from "./steps/9-EnrichContext";
import type { RuntimeDependencies } from "../ports/RuntimeDependencies";

export interface ExecuteRuntimeStartInput {
  start: RuntimeStartInput;
  mode?: "ask" | "plan" | "agent";
  runId?: string;
  deps?: RuntimeDependencies;
  hydrateSnapshot?: StoreSnapshot;
  /** Live MitiiRun event sink — progressive stages while the pump runs. */
  eventSink?: RuntimeEventSink;
  /** Cooperative cancel for in-flight model/tool work. */
  abortSignal?: AbortSignal;
}

/**
 * Runtime start — shell pump 1–11.
 * When deps.model is set, turn loop calls the injected model/tool ports.
 * Persists session carry when deps.sessionStore is composed.
 * Persists gate checkpoints when deps.checkpointStore is composed.
 */
export async function executeRuntimeStart(
  input: ExecuteRuntimeStartInput,
): Promise<RuntimeRunResult> {
  const startedAtMs = Date.now();
  const parsed = runtimeStartInputSchema.parse(input.start);
  const mode = input.mode ?? "agent";
  const meta = await dispatchStartMetaCommand({
    start: parsed,
    mode,
    runId: input.runId,
    deps: input.deps,
  });
  if (meta) return meta;
  const admission = admitAutomationStart({
    mode,
    origin: parsed.origin,
  });
  if (!admission.ok) {
    const runId = input.runId ?? parsed.runId ?? `run_${Date.now()}`;
    return runtimeRunResultSchema.parse({
      schemaVersion: 1,
      runId,
      status: "failed",
      reasonCodes: [...admission.reasonCodes, "runtime_start_admission_reject"],
      usage: {
        modelCalls: 0,
        toolCalls: 0,
        loopIterations: 0,
      },
      answer: admission.message,
    });
  }
  const continuity = await loadDialogueContinuity(
    input.deps,
    parsed.sessionId,
  );
  const start = runtimeStartInputSchema.parse({
    ...parsed,
    history: mergeHistoryContinuity(parsed.history, continuity),
  });
  const sink = input.eventSink ?? input.deps?.eventSink;
  const progressAt = new Date().toISOString();
  const provisionalRunId = input.runId ?? start.runId ?? `run_${Date.now()}`;
  const runIdRef = { current: provisionalRunId };
  const planningUsage = { totals: {} as RuntimeModelUsage, calls: 0 };
  const modelTurnIndex = { current: 0 };

  let deps: RuntimeDependencies | undefined =
    sink && input.deps
      ? { ...input.deps, eventSink: sink }
      : sink
        ? { ...input.deps, eventSink: sink }
        : input.deps;

  // Plan discovery/draft LLM calls never enter TurnLoop — instrument so hosts
  // still receive model_turn token events for the chat meter.
  if (sink && deps?.planningLlm) {
    deps = {
      ...deps,
      planningLlm: instrumentLlmPortForModelTurns(deps.planningLlm, {
        sink,
        getRunId: () => runIdRef.current,
        ...(typeof start.contextWindowTokens === "number"
          ? { contextWindowTokens: start.contextWindowTokens }
          : {}),
        nextTurnIndex: () => {
          modelTurnIndex.current += 1;
          return modelTurnIndex.current;
        },
        onUsage: (usage) => {
          planningUsage.calls += 1;
          planningUsage.totals = mergeRuntimeModelUsage(
            planningUsage.totals,
            usage,
          );
        },
      }),
    };
  }

  if (input.abortSignal && deps) {
    deps = {
      ...deps,
      ...(deps.planningLlm
        ? { planningLlm: bindAbortToLlmPort(deps.planningLlm, input.abortSignal) }
        : {}),
      ...(deps.model
        ? { model: bindAbortToModelPort(deps.model, input.abortSignal) }
        : {}),
    };
  }

  pushRuntimeProgressEvents(sink, {
    runId: provisionalRunId,
    at: progressAt,
    phase: "received",
  });

  const through = await runThroughTurnLoop({
    start,
    mode,
    runId: input.runId ?? start.runId,
    deps,
    hydrateSnapshot: input.hydrateSnapshot,
    abortSignal: input.abortSignal,
    eventSink: sink,
  });

  const decision = through.decision as RuntimeDecisionSketch;
  const runId = through.store.getStore().runId;
  runIdRef.current = runId;
  const cancelled = input.abortSignal?.aborted === true;
  // decided / context_ready / prompt_ready are emitted inside runThroughTurnLoop
  // before the model turn loop so hosts see progress during provider waits.
  const usageSketch = buildRuntimeUsageSketch(
    through.turnLoop,
    through.planPipeline,
    planningUsage.calls > 0
      ? { modelCalls: planningUsage.calls, usage: planningUsage.totals }
      : undefined,
  );
  const storeHydrated = through.hydratedFromSnapshot === true;
  const contextBundle = through.store.getSlice<ContextBundleSketch>(
    "contextBundle",
  );

  const suspendedGateKind =
    through.gate?.status === "suspended"
      ? through.gate.kind
      : through.planGate?.status === "suspended"
        ? through.planGate.kind
        : through.turnLoop?.gate?.status === "suspended"
          ? through.turnLoop.gate.kind
          : undefined;

  const turnCount = Math.max(
    1,
    usageSketch.usage.loopIterations ||
      through.turnLoop?.journal?.length ||
      1,
  );
  const lastHb = through.store.getSlice<{ turnCount?: number }>("lastHeartbeat");
  const turnsSince =
    lastHb?.turnCount != null
      ? Math.max(0, turnCount - lastHb.turnCount)
      : turnCount;
  const mutationBatchSucceeded = (through.turnLoop?.journal ?? []).some(
    (j) =>
      j.status === "succeeded" &&
      (j.effectClass === "mutate" || j.effectClass === "external"),
  );
  const heartbeat =
    suspendedGateKind == null
      ? await maybeSaveHeartbeatCheckpoint({
          deps: input.deps,
          store: through.store,
          runId,
          requestId: runId,
          mode,
          route: decision.route,
          turnCount,
          turnsSinceLastHeartbeat: turnsSince,
          mutationBatchSucceeded,
          heartbeat: input.deps?.heartbeat,
          heartbeatEveryTurns: input.deps?.heartbeatEveryTurns,
          force: cancelled || through.store.isCancelling(),
        })
      : {
          saved: false,
          policyEnabled: false,
          reasonCodes: ["heartbeat_skip_suspended"],
        };
  // Persist the live desk first. Marking cancel before the snapshot would
  // hydrate a cancelled store on Continue and immediately stop again.
  if (cancelled) {
    through.store.requestCancel();
  }

  const handoffHistory = through.store.getSlice<
    Array<{
      fromTaskId: string;
      toTaskId?: string;
      doneSummary: string;
    }>
  >("taskHandoffs");
  const latestNote =
    handoffHistory && handoffHistory.length > 0
      ? handoffHistory[handoffHistory.length - 1]
      : undefined;

  const parity = assembleRuntimeParityFields({
    startMcpServerIds: start.mcpServerIds,
    deps: input.deps,
    contextBundle: contextBundle ?? through.contextBundle,
    turnLoop: through.turnLoop,
    suspendedGateKind,
    latestHandoff: latestNote
      ? {
          fromTaskId: latestNote.fromTaskId,
          toTaskId: latestNote.toTaskId,
          doneSummary: latestNote.doneSummary,
        }
      : undefined,
  });

  let result = await assembleRuntimeStartResult({
    start,
    mode,
    through,
    decision,
    deps: input.deps,
    sink,
    usageSketch,
    parity,
    storeHydrated,
    heartbeatReasonCodes: heartbeat.reasonCodes,
  });
  if (cancelled && !result.reasonCodes.includes("runtime_cancelled")) {
    result = {
      ...result,
      status: "cancelled",
      reasonCodes: [...result.reasonCodes, "runtime_cancelled"],
    };
  }
  const objective = through.store.getSlice<{ ok?: boolean }>("objectiveChecks");
  if (objective?.ok === false) {
    const promoCodes = await promoteAfterObjectiveFail({
      ctx: {
        store: through.store,
        input: start,
        mode,
        deps: input.deps,
        abortSignal: input.abortSignal,
      },
      deps: input.deps,
    });
    if (
      promoCodes.includes("objective_promoted_internal") ||
      promoCodes.includes("objective_repair_loop")
    ) {
      result = await assembleRuntimeStartResult({
        start,
        mode,
        through: {
          ...through,
          turnLoop: through.store.getSlice("turnLoop") ?? through.turnLoop,
          decision: through.store.getSlice("decision") ?? through.decision,
        },
        decision:
          through.store.getSlice<RuntimeDecisionSketch>("decision") ?? decision,
        deps: input.deps,
        sink,
        usageSketch,
        parity,
        storeHydrated,
        heartbeatReasonCodes: heartbeat.reasonCodes,
      });
    }
    const after = through.store.getSlice<{
      ok?: boolean;
      failed?: readonly ObjectiveVerifyCheck[];
    }>("objectiveChecks");
    if (
      after?.ok === false &&
      result.status !== "suspended" &&
      result.status !== "cancelled"
    ) {
      result = {
        ...result,
        status: "failed",
        reasonCodes: [...result.reasonCodes, "objective_verify_failed"],
        ...(result.failure
          ? {}
          : { failure: describeObjectiveFailure(after.failed ?? []) }),
      };
    }
  }

  const assessment = through.store.getSlice<TaskDirectionAssessment>(
    "assessment",
  );
  const endingPosture = deriveEndingPosture({
    mode,
    route: decision.route,
    status: result.status,
    gateKind: result.gateKind,
    mutationSucceeded: mutationBatchSucceeded,
  });
  const continuityFields = {
    priorRoute: decision.route,
    priorTaskBand: assessment?.taskBand,
    endingPosture,
  };

  await saveRuntimeSessionCarry(input.deps, {
    runId: result.runId,
    message: start.message,
    mode,
    gateKind: result.gateKind,
    ...continuityFields,
  });
  await saveDialogueContinuity(input.deps, {
    sessionId: start.sessionId,
    message: start.message,
    mode,
    gateKind: result.gateKind,
    selectedMemoryFacts: selectedMemoryFactsFromItems(
      (contextBundle ?? through.contextBundle)?.memory?.items,
    ),
    ...continuityFields,
  });

  return runtimeRunResultSchema.parse({
    ...result,
    durationMs: Math.max(0, Date.now() - startedAtMs),
    ...stampRunReliability({
      decision,
      taskSize: through.store.getSlice("taskSize"),
      status: result.status,
      reasonCodes: result.reasonCodes,
      failureCode: result.failure?.code,
    }),
  });
}
