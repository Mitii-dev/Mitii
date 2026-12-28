/** Build RuntimeRunResult from through-turn pump outputs (start facade). */
import { formatPlanAsAnswer, type PlanArtifact } from "../../../modules/planning";
import {
  runtimeRunResultSchema,
  type RuntimeRunResult,
} from "../../contracts/output/RuntimeRunResult";
import type { RuntimeStartInput } from "../../contracts/input/RuntimeStartInput";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import { saveRuntimeGateCheckpoint } from "../checkpoint/SaveRuntimeGateCheckpoint";
import { assembleFinishConverge } from "./AssembleFinishConverge";
import { assembleFinishMemoryCommit, finishMemoryStoreFields } from "./AssembleFinishMemoryCommit";
import { mintPlanFingerprintOnSuspend } from "./MintPlanFingerprintOnSuspend";
import { resolveFinishGrantEffect } from "./ResolveFinishGrantEffect";
import { buildPendingApprovalFromStore } from "./BuildPendingApprovalFromStore";
import type { RuntimeParityFields } from "./AssembleRuntimeParityFields";
import { formatVerifyNote, mergeAnswerWithLeftover, sliceProgressFields } from "./SliceProgressFields";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import type { VerifyFinishSketch } from "../../flow/steps/11-VerifyFinish";
import { verifyFinish, verifyFinishAsync } from "../../flow/steps/11-VerifyFinish";
import type { RunThroughTurnLoopResult } from "../../flow/RunThroughTurnLoop";
import { pushRuntimeProgressEvents } from "../events/PushRuntimeProgressEvents";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import { buildRuntimeUsageSketch } from "../usage/BuildRuntimeUsageSketch";
import type { TaskList } from "../../../modules/task-list";
import { finalizeCampaignSliceOnFinish } from "../task/FinalizeCampaignSliceOnFinish";
import { closeoutClaimReasonCodes, resolveCampaignFinishStatus, resolveCloseoutVerifyVerdict } from "../campaign/FinishTaskCampaign";
import { agentOutcomeFromVerifyFlags } from "../verify/ResolveRunVerifyVerdict";
import { settleCampaignFinishStatus } from "../campaign/SettleCampaignFinishStatus";
import { collectOpenTaskTitles } from "../campaign/CollectOpenTaskTitles";
import { assembleCampaignEndingAnswer } from "../campaign/AssembleCampaignEndingAnswer";
import { planReviewCheckpointFields } from "../plan/PlanReviewCheckpointFields";
import { hasOpenExecutionChecklist } from "../task/HydrateStartTaskList";
import { applyFinishDeskPolicy } from "../task/ApplyFinishDeskPolicy";
import { isVerifyRepairDesk, shouldSealVerifyRepairDesk } from "../task/SealVerifyRepairDesk";
import { resolveFinishAgentEvidence } from "../task/ResolveFinishAgentEvidence";
import { environmentLimitedVerifyCommands } from "../campaign/EnvironmentLimitedBlock";
import {
  finishAgentVerifyFlags,
  scoreFinishVerifyEvidence,
} from "../task/ScoreFinishVerifyEvidence";
import { assembleFinishRunSummary } from "./AssembleFinishRunSummary";
import { sliceClarificationResultFields } from "../clarification";

type UsageSketch = ReturnType<typeof buildRuntimeUsageSketch>;
export async function assembleRuntimeStartResult(input: {
  start: RuntimeStartInput;
  mode: "ask" | "plan" | "agent";
  through: RunThroughTurnLoopResult;
  decision: RuntimeDecisionSketch;
  deps?: RuntimeDependencies;
  sink?: RuntimeEventSink;
  usageSketch: UsageSketch;
  parity: RuntimeParityFields;
  storeHydrated: boolean;
  heartbeatReasonCodes: readonly string[];
}): Promise<RuntimeRunResult> {
  const {
    start,
    mode,
    through,
    decision,
    deps,
    sink,
    usageSketch,
    parity,
    storeHydrated,
  } = input;
  const body = decision.routeBody;
  const runId = through.store.getStore().runId;

  if (through.gate?.status === "suspended") {
    const clarify = sliceClarificationResultFields(through.gate.payload);
    return runtimeRunResultSchema.parse({
      schemaVersion: 1,
      runId,
      status: "suspended",
      route: decision.route,
      plateId: decision.plateId,
      grantProfile: decision.grantProfile,
      planningDepth: decision.planningDepth,
      gateKind: through.gate.kind,
      checkpointSaved: through.gate.checkpointSaved,
      storeHydrated,
      ...clarify,
      usage: usageSketch.usage,
      toolInvocations: usageSketch.toolInvocations,
      mcpServerIds: parity.mcpServerIds,
      handoff: parity.handoff,
      context: parity.context,
      prompt: parity.prompt,
      reasonCodes: [
        ...decision.reasonCodes,
        ...through.gate.reasonCodes,
        ...parity.reasonCodes,
        ...(storeHydrated ? ["runtime_store_hydrated"] : []),
        "runtime_start_suspended",
      ],
    });
  }

  if (through.planGate?.status === "suspended") {
    const planArtifact = through.store.getSlice<Record<string, unknown>>(
      "planArtifact",
    );
    const planFingerprint = mintPlanFingerprintOnSuspend({
      runId,
      plateId: decision.plateId,
      planArtifact,
      setSlice: (key, value) => through.store.setSlice(key, value),
    });
    const clarify = sliceClarificationResultFields(through.planGate.payload);
    const checkpointSaved = await saveRuntimeGateCheckpoint(deps, {
      runId,
      requestId: start.runId ?? runId,
      gateKind: through.planGate.kind ?? "plan_approval_required",
      reasonCodes: through.planGate.reasonCodes,
      payload: {
        planFingerprint,
        ...(planArtifact ? { plan: planArtifact } : {}),
        ...clarify,
      },
      storeSnapshot: through.store.snapshot(),
      liveStore: through.store,
    });
    const planAnswer =
      through.planGate.kind === "plan_approval_required" && planArtifact
        ? formatPlanAsAnswer(planArtifact as unknown as PlanArtifact)
        : undefined;
    const sliced = sliceProgressFields(through.store, { mode });
    const {
      leftoverAnswer: _planLeftover,
      taskList: awaitingBuildDesk,
      ...planProgressRest
    } = sliced;
    const planProgressFields =
      through.planGate.kind === "plan_approval_required"
        ? planProgressRest
        : { ...planProgressRest, ...(awaitingBuildDesk ? { taskList: awaitingBuildDesk } : {}) };
    return runtimeRunResultSchema.parse({
      schemaVersion: 1,
      runId,
      status: "suspended",
      route: decision.route,
      plateId: decision.plateId,
      grantProfile: decision.grantProfile,
      planningDepth: decision.planningDepth,
      gateKind: through.planGate.kind,
      checkpointSaved: checkpointSaved || through.planGate.checkpointSaved,
      storeHydrated,
      planFingerprint,
      ...(planArtifact ? { plan: planArtifact } : {}),
      ...planProgressFields,
      ...clarify,
      ...(planAnswer ? { answer: planAnswer } : {}),
      usage: usageSketch.usage,
      toolInvocations: usageSketch.toolInvocations,
      mcpServerIds: parity.mcpServerIds,
      handoff: parity.handoff,
      context: parity.context,
      prompt: parity.prompt,
      reasonCodes: [
        ...decision.reasonCodes,
        ...through.planGate.reasonCodes,
        ...parity.reasonCodes,
        ...(storeHydrated ? ["runtime_store_hydrated"] : []),
        "runtime_start_plan_gate",
      ],
    });
  }

  if (
    through.planGate?.status === "completed" &&
    through.planGate.terminal === "plan_ready_complete"
  ) {
    const planArtifact = through.store.getSlice<Record<string, unknown>>(
      "planArtifact",
    );
    const planFingerprint = mintPlanFingerprintOnSuspend({
      runId,
      plateId: decision.plateId,
      planArtifact,
      setSlice: (key, value) => through.store.setSlice(key, value),
    });
    const planAnswer = planArtifact
      ? formatPlanAsAnswer(planArtifact as unknown as PlanArtifact)
      : undefined;
    const {
      leftoverAnswer: _readyLeftover,
      ...planProgressFields
    } = sliceProgressFields(through.store, { mode });
    return runtimeRunResultSchema.parse({
      schemaVersion: 1,
      runId,
      status: "completed",
      route: decision.route,
      plateId: decision.plateId,
      grantProfile: decision.grantProfile,
      planningDepth: decision.planningDepth,
      storeHydrated,
      planFingerprint,
      ...(planArtifact ? { plan: planArtifact } : {}),
      ...planProgressFields,
      ...(planAnswer ? { answer: planAnswer } : {}),
      usage: usageSketch.usage,
      toolInvocations: usageSketch.toolInvocations,
      mcpServerIds: parity.mcpServerIds,
      handoff: parity.handoff,
      context: parity.context,
      prompt: parity.prompt,
      reasonCodes: [
        ...decision.reasonCodes,
        ...through.planGate.reasonCodes,
        ...parity.reasonCodes,
        ...(storeHydrated ? ["runtime_store_hydrated"] : []),
        "runtime_start_plan_ready",
      ],
    });
  }

  if (through.turnLoop?.gate?.status === "suspended") {
    const mutationGate = through.turnLoop.gate;
    const pendingSlice = through.store.getSlice<{
      toolId?: string;
      invocationId?: string;
      args?: unknown;
      policyException?: { toolId?: string; reason?: string; argv?: string[] };
    }>("pendingMutationApproval");
    const pendingApproval = buildPendingApprovalFromStore({
      pending: pendingSlice,
      gateToolId: mutationGate.toolId,
      gateInvocationId: mutationGate.invocationId,
    });
    const checkpointSaved = await saveRuntimeGateCheckpoint(deps, {
      runId,
      requestId: start.runId ?? runId,
      gateKind: mutationGate.kind,
      reasonCodes: mutationGate.reasonCodes,
      payload: {
        toolId: mutationGate.toolId,
        invocationId: mutationGate.invocationId,
        ...(pendingApproval
          ? {
              approvalId: pendingApproval.approvalId,
              fingerprint: pendingApproval.fingerprint,
              args: pendingApproval.arguments,
            }
          : {}),
        ...planReviewCheckpointFields(mutationGate.kind, through.store),
      },
      storeSnapshot: through.store.snapshot(),
      liveStore: through.store,
    });
    return runtimeRunResultSchema.parse({
      schemaVersion: 1, runId,
      status: "suspended",
      route: decision.route,
      plateId: decision.plateId,
      grantProfile: decision.grantProfile,
      planningDepth: decision.planningDepth,
      gateKind: mutationGate.kind,
      checkpointSaved,
      storeHydrated,
      usage: usageSketch.usage,
      toolInvocations: usageSketch.toolInvocations,
      ...(pendingApproval ? { pendingApproval } : {}),
      ...planReviewCheckpointFields(mutationGate.kind, through.store),
      mcpServerIds: parity.mcpServerIds,
      handoff: parity.handoff,
      context: parity.context,
      prompt: parity.prompt,
      reasonCodes: [
        ...decision.reasonCodes,
        ...(through.turnLoop.reasonCodes ?? []),
        ...mutationGate.reasonCodes,
        ...parity.reasonCodes,
        ...(storeHydrated ? ["runtime_store_hydrated"] : []),
        "runtime_start_mutation_gate",
      ],
    });
  }

  let verify: VerifyFinishSketch | undefined;
  const runnerCodes: string[] = [];
  let runnerStatus:
    | "passed"
    | "failed"
    | "skipped"
    | "unavailable"
    | "repair_requested"
    | "repair_capped"
    | "blocked"
    | undefined;

  if (body?.runVerify || decision.verification?.required) {
    // One Verifying… stage only — onProgress used to double-emit the same row.
    pushRuntimeProgressEvents(sink, {
      runId,
      at: new Date().toISOString(),
      phase: "verifying",
    });
    const verifyChangedPaths = [
      ...new Set(
        [
          ...(start.host?.dirtyPaths ?? []),
          ...(through.store.getSlice<string[]>("changedFiles") ?? []),
          ...(through.store.getSlice<string[]>("mutatedPaths") ?? []),
        ]
          .map((path) => path.replace(/\\/g, "/").trim())
          .filter((path) => path.length > 0),
      ),
    ].slice(0, 64);
    verify = await verifyFinishAsync(
      {
        store: through.store,
        input: start,
        mode,
        deps,
      },
      {
        runId,
        runner: deps?.verification,
        workspaceRoot: start.host?.cwd,
        changedPaths: verifyChangedPaths,
      },
    );
    if (verify.outcome) {
      runnerStatus = verify.outcome.status;
      runnerCodes.push(...verify.outcome.reasonCodes);
    }
  } else {
    verify = verifyFinish({
      store: through.store,
      input: start,
      mode,
    });
  }

  const answer = through.store.getSlice<string>("lastAssistantText");
  const trimmed =
    typeof answer === "string" && answer.trim().length > 0
      ? answer.trim()
      : undefined;

  const usage =
    trimmed || usageSketch.usage.modelCalls > 0
      ? {
          ...usageSketch.usage,
          modelCalls: Math.max(1, usageSketch.usage.modelCalls),
        }
      : usageSketch.usage;

  const environmentLimitedCommands = environmentLimitedVerifyCommands(through.store.getSlice("taskList"));
  const verifySketch = verify
    ? {
        ranVerify: verify.ranVerify,
        invalidated: verify.invalidated,
        finished: verify.finished,
        ...(runnerStatus ? { runnerStatus } : {}),
        ...(runnerCodes.length > 0 ? { reasonCodes: runnerCodes.slice(0, 12) } : {}),
        ...(verify.outcome?.checksRun?.length
          ? { checksRun: [...verify.outcome.checksRun].slice(0, 16) }
          : {}),
        ...(verify.outcome?.checks?.length ? { checks: verify.outcome.checks } : {}),
        ...finishAgentVerifyFlags(
          scoreFinishVerifyEvidence({
            journal: usageSketch.toolInvocations,
            plan: through.store.getSlice<PlanArtifact>("planArtifact"),
            changedFiles:
              through.store.getSlice<string[]>("changedFiles") ??
              through.store.getSlice<string[]>("mutatedPaths") ??
              [],
            environmentLimitedCommands,
          }),
        ),
      }
    : undefined;

  const finishStatus = resolveCampaignFinishStatus({
    cancelling: through.store.isCancelling(),
    suspendContinue: Boolean(verify?.suspendContinue),
    blockedRunner: runnerStatus === "blocked",
    taskList: through.store.getSlice("taskList"),
    phaseStatus: through.store.getSlice<string>("phaseStatus"),
    plan: through.store.getSlice<PlanArtifact>("planArtifact"),
    completedStepIds: through.store.getSlice<string[]>("completedPlanStepIds"),
  });

  const changedFiles =
    through.store.getSlice<string[]>("changedFiles") ??
    through.store.getSlice<string[]>("mutatedPaths") ??
    [];
  const editsLanded = Array.isArray(changedFiles) && changedFiles.length > 0;
  const agentEvidence = resolveFinishAgentEvidence({
    journal: usageSketch.toolInvocations,
    plan: through.store.getSlice<PlanArtifact>("planArtifact"),
    changedFiles,
    environmentLimitedCommands,
  });
  const evidenceWantsRepair = shouldSealVerifyRepairDesk({
    ...(agentEvidence ? { agentEvidence } : {}),
    ...(runnerStatus ? { runnerStatus } : {}),
    ...(runnerCodes.length > 0 ? { runnerReasonCodes: runnerCodes } : {}),
  });
  const verifyPassed =
    agentEvidence?.outcome === "passed" || runnerStatus === "passed";

  const finishDeskBase = {
    store: through.store,
    mode,
    verifyPassed,
    finishStatus,
    ...(agentEvidence ? { agentEvidence } : {}),
    ...(runnerStatus ? { runnerStatus } : {}),
    ...(runnerCodes.length > 0 ? { runnerReasonCodes: runnerCodes } : {}),
    ...(verify?.outcome?.checksRun?.length
      ? { checksRun: verify.outcome.checksRun }
      : {}),
    changedFiles,
    editsLanded,
    ...(trimmed ? { answer: trimmed } : {}),
    ...(decision.route ? { route: decision.route } : {}),
  } as const;

  // Soft-pass restore / reconcile first — keep campaign live for finalize.
  const deskPrep = applyFinishDeskPolicy({
    ...finishDeskBase,
    sealRepair: false,
  });

  const alreadyRepairing = isVerifyRepairDesk(
    through.store.getSlice<TaskList>("taskList"),
  );

  // Advance the campaign slice before any repair seal so the last item can
  // finish, and mid-plan verify fails do not freeze Plan Continue.
  const campaignFinalize = (finishStatus === "completed" || finishStatus === "partially_completed") && mode === "agent" && !alreadyRepairing ? finalizeCampaignSliceOnFinish({ store: through.store, editsLanded }) : { advanced: false, advancedIds: [] as string[], reasonCodes: [] as string[] };

  // Seal / defer after finalize — open campaign → defer; exhausted → seal.
  const deskSeal = evidenceWantsRepair
    ? applyFinishDeskPolicy({
        ...finishDeskBase,
        sealRepair: true,
      })
    : applyFinishDeskPolicy({
        ...finishDeskBase,
        sealRepair: false,
      });
  const desk = {
    reasonCodes: [
      ...deskPrep.reasonCodes,
      ...campaignFinalize.reasonCodes,
      ...deskSeal.reasonCodes,
    ],
  };
  const sealRepair = desk.reasonCodes.some(
    (code) =>
      code === "tasklist_sealed_verify_repair" ||
      code === "tasklist_updated_verify_repair" ||
      code === "tasklist_sealed_verify_repair_from_pending",
  );
  const advancedThisTurn =
    through.store.getSlice<string[]>("campaignAdvancedThisTurn") ??
    campaignFinalize.advancedIds;
  const settledFinishStatusRaw = settleCampaignFinishStatus({
    finishStatus,
    cancelling: through.store.isCancelling(),
    suspendContinue: Boolean(verify?.suspendContinue),
    blockedRunner: runnerStatus === "blocked",
    taskList: through.store.getSlice("taskList"),
    phaseStatus: through.store.getSlice<string>("phaseStatus"),
    plan: through.store.getSlice<PlanArtifact>("planArtifact"),
    completedStepIds: through.store.getSlice<string[]>("completedPlanStepIds"),
  });
  const openAfter =
    hasOpenExecutionChecklist(through.store.getSlice<TaskList>("taskList"));
  // Open campaign desk must never look fully done — even if an earlier
  // empty-list finish path resolved to completed.
  const settledFinishStatus =
    settledFinishStatusRaw === "completed" && openAfter
      ? "partially_completed"
      : settledFinishStatusRaw;
  const verifyNote = formatVerifyNote({
    ranVerify: verify?.ranVerify,
    runnerStatus,
    reasonCodes: runnerCodes,
    ...(agentEvidence?.note ? { agentEvidence: agentEvidence.note } : {}),
  });
  const openTitles = collectOpenTaskTitles(
    through.store.getSlice<TaskList>("taskList"),
  );

  const grantEffect = resolveFinishGrantEffect(decision);

  const runSummary = await assembleFinishRunSummary({
    mode,
    finishStatus: settledFinishStatus,
    userGoal: start.message?.trim() || trimmed || "Complete the requested work",
    ...(decision.route ? { route: decision.route } : {}),
    ...(grantEffect ? { maximumWorkspaceEffect: grantEffect } : {}),
    changedFiles,
    toolInvocations: usageSketch.toolInvocations.map((item) => ({
      toolId: item.toolId,
      status: item.status,
      ...(item.summary ? { summary: item.summary } : {}),
      ...(typeof item.exitCode === "number" ? { exitCode: item.exitCode } : {}),
    })),
    ...(agentEvidence ? { agentEvidence } : {}),
    openTitles,
    ...(trimmed ? { draftAnswer: trimmed } : {}),
    ...(deps ? { deps } : {}),
  });
  const usedLlmSummary = Boolean(runSummary.summaryMarkdown);

  const progressFields = sliceProgressFields(through.store, {
    mode,
    appendLeftover: !usedLlmSummary && (settledFinishStatus === "completed" || settledFinishStatus === "partially_completed") && openAfter && (editsLanded || campaignFinalize.advanced || sealRepair),
    ...(advancedThisTurn.length > 0
      ? { advancedThisTurnIds: advancedThisTurn }
      : {}),
    ...(editsLanded ? { changedFiles } : {}),
    verifyNote,
  });
  const { leftoverAnswer, ...progressForResult } = progressFields;
  const finalAnswer = assembleCampaignEndingAnswer({ answer: usedLlmSummary ? runSummary.mergedAnswer : mergeAnswerWithLeftover(trimmed, leftoverAnswer), status: settledFinishStatus, phaseStatus: through.store.getSlice<string>("phaseStatus"), phaseName: through.store.getSlice<{ activePhaseName?: string }>("campaignState")?.activePhaseName, taskList: through.store.getSlice("taskList"), changedFiles, verifyNote, verifyVerdict: resolveCloseoutVerifyVerdict({ ...(agentEvidence ? { agentEvidence } : {}), ...(verifySketch ? { agentOutcome: agentOutcomeFromVerifyFlags(verifySketch) ?? "none" } : {}), ...(runnerStatus ? { runnerStatus } : {}), invalidated: verifySketch?.invalidated === true, hollowInline: runnerCodes.includes("verification_runner_inline") }), remainingTitles: openTitles });

  const memory = await assembleFinishMemoryCommit({
    mode,
    finishStatus: settledFinishStatus,
    decision,
    verify,
    deps,
    start,
    runId,
    trimmedAnswer: finalAnswer,
    journal: through.turnLoop?.journal ?? [],
    planObjective: through.store.getSlice<{ objective?: string }>("planArtifact")?.objective,
    ...finishMemoryStoreFields(through.store, start.host?.dirtyPaths),
  });

  const converge = assembleFinishConverge({
    finishStatus: settledFinishStatus,
    mode,
    store: through.store,
    changedFiles,
    verifySketch,
    deskOpen: openAfter,
  });

  return runtimeRunResultSchema.parse({
    schemaVersion: 1,
    runId,
    status: settledFinishStatus,
    route: decision.route,
    plateId: decision.plateId,
    grantProfile: decision.grantProfile,
    planningDepth: decision.planningDepth,
    answer: finalAnswer,
    usage,
    toolInvocations: usageSketch.toolInvocations,
    verify: verifySketch,
    memoryCommit: {
      committed: memory.committed,
      factCount: memory.factCount,
    },
    mcpServerIds: parity.mcpServerIds,
    context: parity.context,
    prompt: parity.prompt,
    storeHydrated,
    ...progressForResult,
    ...(converge ? { converge } : {}),
    ...(settledFinishStatus === "suspended" ? { gateKind: "continue_required" as const } : {}),
    reasonCodes: [
      ...decision.reasonCodes,
      ...(through.turnLoop?.reasonCodes ?? []),
      ...(verify?.reasonCodes ?? []),
      ...runnerCodes,
      ...memory.reasonCodes,
      ...parity.reasonCodes,
      ...input.heartbeatReasonCodes,
      ...runSummary.reasonCodes,
      ...(storeHydrated ? ["runtime_store_hydrated"] : []),
    ...(progressForResult.nextAction ? ["runtime_slice_next_action"] : []),
      ...campaignFinalize.reasonCodes,
      ...closeoutClaimReasonCodes(finalAnswer),
      ...desk.reasonCodes,
      ...(converge?.reasonCodes ?? []),
      settledFinishStatus === "completed" ? "runtime_start_completed" : `runtime_start_${settledFinishStatus}`,
    ],
  });
}
