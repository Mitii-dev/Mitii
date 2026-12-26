import {
  runtimeResumeInputSchema,
  type RuntimeResumeInput,
} from "../contracts/input/RuntimeResumeInput";
import {
  runtimeRunResultSchema,
  type RuntimeRunResult,
} from "../contracts/output/RuntimeRunResult";
import {
  resumeCheckpointConflict,
  resumeClarification,
  resumeContinueDecision,
  resumeAuthOrDependency,
  resumeExternalSideEffect,
  resumeGrantExpansion,
  resumeMutationApproval,
  resumePlanDecision,
  type ResumePlan,
} from "../helpers/gates";
import { applyClearContextOnBuild } from "../helpers/plan-build/ApplyClearContextOnBuild";
import { checkPlanFreshness } from "../helpers/plan-build/CheckPlanFreshness";
import { buildPlanFingerprint } from "../helpers/plan-build/CheckPlanFreshness";
import { readStoreSnapshotFromCheckpoint } from "../helpers/checkpoint/ReadStoreSnapshotFromCheckpoint";
import type { RuntimeEventSink } from "../helpers/events/RuntimeEventChannel";
import { steerPlanArtifact } from "../helpers/plan";
import { buildApprovedPlanExecuteMessage } from "../helpers/plan/BuildApprovedPlanExecuteMessage";
import {
  planArtifactSchema,
  type PlanArtifact,
} from "../../modules/planning";
import {
  markSealedAssessmentReuse,
  mergeHostPolicyIntoResumeStart,
  mergeHostSituationIntoResumeStart,
  readHostPolicyCarry,
  readHostSituationCarry,
} from "../helpers/carry";
import { applyReplateToSnapshot } from "../helpers/replate";
import { settleApprovedMutationOnResume } from "../helpers/turn/SettleApprovedMutationOnResume";
import { settleDeniedMutationOnResume } from "../helpers/turn/SettleDeniedMutationOnResume";
import type { StoreSnapshot } from "../helpers/store/StoreSnapshot";
import type { RuntimeDependencies } from "../ports/RuntimeDependencies";
import { executeRuntimeStart } from "./ExecuteRuntimeStart";
import { resolveClarificationAnswer } from "../helpers/clarification";

/**
 * Runtime resume — maps host decision → reenter plan, then re-runs start shell.
 * Loads session carry from deps.sessionStore when message/mode omitted.
 * Checks Build plan freshness when approving a plan.
 */

export async function executeRuntimeResume(
  input: RuntimeResumeInput & {
    /** Prior message; optional when sessionStore has carry for runId. */
    message?: string;
    mode?: "ask" | "plan" | "agent";
    deps?: RuntimeDependencies;
    eventSink?: RuntimeEventSink;
    abortSignal?: AbortSignal;
  },
): Promise<RuntimeRunResult> {
  const parsed = runtimeResumeInputSchema.parse({
    runId: input.runId,
    decision: input.decision,
    target: input.target,
    conflictAction: input.conflictAction,
    authAction: input.authAction,
    clarifyAnswer: input.clarifyAnswer,
    guidance: input.guidance,
    approvedPlanFingerprint: input.approvedPlanFingerprint,
    approvalMode: input.approvalMode,
    clearContextOnBuild: input.clearContextOnBuild,
    livingPlanReviseEnabled: input.livingPlanReviseEnabled,
    planSteer: input.planSteer,
    savedPlanPath: input.savedPlanPath,
  });
  const decision = parsed.decision ?? "continue";
  const plan = mapResumeDecision(
    decision,
    parsed.target,
    parsed.conflictAction,
    parsed.authAction,
  );

  if (plan.terminal) {
    // Drop the gate checkpoint so a later host action cannot resume execute
    // after the user kept/rejected the plan without building.
    await input.deps?.checkpointStore?.delete?.(parsed.runId);
    return runtimeRunResultSchema.parse({
      schemaVersion: 1,
      runId: parsed.runId,
      status: "cancelled",
      resumeReenter: plan.reenter,
      reasonCodes: [
        ...(plan.reasonCodes ?? []),
        "runtime_resume_terminal",
      ],
    });
  }

  // Mutation deny: the declined call is handed back to the model as its tool
  // result and the run continues. With no saved conversation to continue, the
  // run stops — it never rediscovers from the original prompt.
  const mutationDenied =
    decision === "reject" &&
    (parsed.target === "mutation" || parsed.target === "destructive");
  let deniedSnapshot: StoreSnapshot | undefined;
  const denyCodes: string[] = [];
  if (mutationDenied) {
    const priorForDeny = await input.deps?.checkpointStore?.load?.(
      parsed.runId,
    );
    const denied = settleDeniedMutationOnResume({
      snapshot: readStoreSnapshotFromCheckpoint(priorForDeny),
      checkpointPayload: priorForDeny?.payload as
        | Record<string, unknown>
        | undefined,
    });
    if (!denied.canContinueLoop) {
      await input.deps?.checkpointStore?.delete?.(parsed.runId);
      return runtimeRunResultSchema.parse({
        schemaVersion: 1,
        runId: parsed.runId,
        status: "cancelled",
        resumeReenter: plan.reenter,
        reasonCodes: [
          ...(plan.reasonCodes ?? []),
          ...denied.reasonCodes,
          "runtime_resume_mutation_denied",
          "runtime_resume_terminal",
        ],
      });
    }
    deniedSnapshot = denied.snapshot;
    denyCodes.push(...denied.reasonCodes, "runtime_resume_mutation_denied");
  }

  const carry = await input.deps?.sessionStore?.load(parsed.runId);
  const priorCheckpoint = await input.deps?.checkpointStore?.load?.(
    parsed.runId,
  );
  if (mutationDenied) {
    await input.deps?.checkpointStore?.delete?.(parsed.runId);
  }
  const priorMessage =
    input.message?.trim() || carry?.message?.trim() || "";
  const clarifyAnswerRaw = parsed.clarifyAnswer?.trim();
  const guidance = parsed.guidance?.trim();

  // Host mode wins when the UI switches plan/ask/agent on resume.
  const mode = input.mode ?? carry?.mode ?? "agent";
  let hydrateSnapshot =
    deniedSnapshot ?? readStoreSnapshotFromCheckpoint(priorCheckpoint);
  const clarifySession = hydrateSnapshot?.slices.clarificationSession as
    | import("../helpers/clarification").ClarificationSession
    | undefined;
  const resolvedPatch = clarifyAnswerRaw
    ? resolveClarificationAnswer(clarifyAnswerRaw, clarifySession)
    : undefined;
  const clarifyAnswer =
    resolvedPatch?.label?.trim() ||
    clarifySession?.options.find(
      (option) =>
        option.id === clarifyAnswerRaw ||
        option.label.toLowerCase() === clarifyAnswerRaw?.toLowerCase(),
    )?.label ||
    clarifyAnswerRaw;
  // Keep the original ask when clarifying — alone, the answer is too thin to
  // re-route / re-plan. Format matches hasResolvedClarification ("\nClarification:").
  const message = clarifyAnswer
    ? priorMessage
      ? `${priorMessage}\nClarification: ${clarifyAnswer}`
      : `Clarification: ${clarifyAnswer}`
    : guidance || priorMessage;

  if (!message) {
    throw new Error("runtime_resume_missing_message");
  }
  const replateCodes: string[] = [];
  const steerCodes: string[] = [];

  // S3A-STEER: patch or full-replace plan artifact (S5) without rediscovery.
  if (decision === "steer" && parsed.planSteer && hydrateSnapshot) {
    const priorPlan = hydrateSnapshot.slices.planArtifact as
      | PlanArtifact
      | undefined;
    if (priorPlan && typeof priorPlan === "object" && "phases" in priorPlan) {
      const replaceParsed = parsed.planSteer.replacePlan
        ? planArtifactSchema.safeParse(parsed.planSteer.replacePlan)
        : undefined;
      const steered = steerPlanArtifact({
        plan: priorPlan,
        patch: parsed.planSteer,
        ...(replaceParsed?.success ? { replacePlan: replaceParsed.data } : {}),
      });
      const nextFingerprint = steered.fullReplace
        ? buildPlanFingerprint({
            runId: parsed.runId,
            plateId: steered.plan.phases[0]?.id,
          })
        : undefined;
      hydrateSnapshot = {
        ...hydrateSnapshot,
        slices: {
          ...hydrateSnapshot.slices,
          planArtifact: steered.plan,
          ...(nextFingerprint ? { planFingerprint: nextFingerprint } : {}),
          planSteer: {
            needsRediscovery: steered.needsRediscovery,
            reasonCodes: steered.reasonCodes,
            fullReplace: steered.fullReplace === true,
          },
        },
      };
      steerCodes.push(...steered.reasonCodes);
    }
  }

  // S10-REPLATE: approve-plan mints a new execute decision (scopes ⊆ plan).
  if (plan.replate) {
    const applied = applyReplateToSnapshot({
      snapshot: hydrateSnapshot,
      mcpServerIds: input.deps?.mcpServerIds,
    });
    hydrateSnapshot = applied.snapshot;
    replateCodes.push(...applied.reasonCodes);
  }

  const storePlanFingerprint =
    (typeof hydrateSnapshot?.slices.planFingerprint === "string"
      ? hydrateSnapshot.slices.planFingerprint
      : undefined) ??
    (typeof priorCheckpoint?.payload?.planFingerprint === "string"
      ? priorCheckpoint.payload.planFingerprint
      : undefined);

  const freshness =
    decision === "approve" && (parsed.target === "plan" || parsed.target == null)
      ? checkPlanFreshness({
          approvedPlanFingerprint: parsed.approvedPlanFingerprint,
          storePlanFingerprint,
        })
      : { reasonCodes: [] as string[] };

  // C6 — hard block stale Build when both fingerprints are present.
  if (
    decision === "approve" &&
    (parsed.target === "plan" || parsed.target == null) &&
    "fresh" in freshness &&
    freshness.fresh === false &&
    parsed.approvedPlanFingerprint &&
    storePlanFingerprint
  ) {
    return runtimeRunResultSchema.parse({
      schemaVersion: 1,
      runId: parsed.runId,
      status: "failed",
      resumeReenter: plan.reenter,
      planFresh: false,
      planFingerprint: storePlanFingerprint,
      reasonCodes: [
        ...(plan.reasonCodes ?? []),
        ...freshness.reasonCodes,
        "plan_stale_build_blocked",
        "runtime_resume_completed",
      ],
    });
  }

  const clearContextCodes: string[] = [];
  if (
    decision === "approve" &&
    parsed.target === "plan" &&
    parsed.clearContextOnBuild !== false &&
    hydrateSnapshot
  ) {
    const cleared = applyClearContextOnBuild({
      slices: hydrateSnapshot.slices as Record<string, unknown>,
    });
    hydrateSnapshot = {
      ...hydrateSnapshot,
      slices: cleared.slices,
    };
    clearContextCodes.push(...cleared.reasonCodes);
  }

  // W9 — opt-in living revise for this Build/execute campaign.
  if (
    decision === "approve" &&
    parsed.target === "plan" &&
    hydrateSnapshot &&
    parsed.livingPlanReviseEnabled !== false
  ) {
    hydrateSnapshot = {
      ...hydrateSnapshot,
      slices: {
        ...hydrateSnapshot.slices,
        livingPlanReviseEnabled: true,
        livingPlanReviseCount: 0,
      },
    };
    clearContextCodes.push("plan_living_revise_enabled");
  }

  const settleCodes: string[] = [];
  // Mutation approve: settle the pending tool, then continue the turn loop
  // from saved messages — never restart discovery from the original prompt.
  if (plan.replayTool) {
    const settled = await settleApprovedMutationOnResume({
      snapshot: hydrateSnapshot,
      checkpointPayload: priorCheckpoint?.payload as
        | Record<string, unknown>
        | undefined,
      tools: input.deps?.tools,
      eventSink: input.eventSink,
      runId: parsed.runId,
      abortSignal: input.abortSignal,
    });
    settleCodes.push(...settled.reasonCodes);
    hydrateSnapshot = settled.snapshot;
    await input.deps?.checkpointStore?.delete?.(parsed.runId);

    // The user stopped the run while the approved command was running: that
    // is a cancellation, never a completed or failed run.
    if (input.abortSignal?.aborted) {
      return runtimeRunResultSchema.parse({
        schemaVersion: 1,
        runId: parsed.runId,
        status: "cancelled",
        resumeReenter: plan.reenter,
        reasonCodes: [
          ...(plan.reasonCodes ?? []),
          ...settleCodes,
          "runtime_resume_cancelled_during_approved_call",
        ],
      });
    }

    if (!settled.settled && !settled.canContinueLoop) {
      return runtimeRunResultSchema.parse({
        schemaVersion: 1,
        runId: parsed.runId,
        status: "failed",
        resumeReenter: plan.reenter,
        ...(settled.failure ? { failure: settled.failure } : {}),
        reasonCodes: [
          ...(plan.reasonCodes ?? []),
          ...settleCodes,
          ...(carry ? ["runtime_resume_from_session_carry"] : []),
          ...(priorCheckpoint ? ["runtime_resume_from_gate_checkpoint"] : []),
          "runtime_resume_mutation_settle_failed",
        ],
      });
    }

    if (!settled.canContinueLoop) {
      return runtimeRunResultSchema.parse({
        schemaVersion: 1,
        runId: parsed.runId,
        status: "completed",
        answer: settled.toolId
          ? `Applied ${settled.toolId}${settled.summary ? ` — ${settled.summary}` : ""}.`
          : "Mutation applied.",
        resumeReenter: plan.reenter,
        reasonCodes: [
          ...(plan.reasonCodes ?? []),
          ...settleCodes,
          ...(carry ? ["runtime_resume_from_session_carry"] : []),
          ...(priorCheckpoint ? ["runtime_resume_from_gate_checkpoint"] : []),
          "runtime_resume_mutation_settled_terminal",
          "runtime_resume_completed",
        ],
      });
    }
  }

  const approvedPlan =
    decision === "approve" && parsed.target === "plan"
      ? (hydrateSnapshot?.slices.planArtifact as PlanArtifact | undefined)
      : undefined;
  const executeMessage = approvedPlan
    ? buildApprovedPlanExecuteMessage({
        originalMessage: message,
        objective: approvedPlan.objective,
      })
    : message;

  const resumedPlanPath = parsed.savedPlanPath?.trim();
  if (resumedPlanPath && hydrateSnapshot) {
    hydrateSnapshot = {
      ...hydrateSnapshot,
      slices: {
        ...hydrateSnapshot.slices,
        savedPlanPath: resumedPlanPath,
      },
    };
  }

  // A resume continues the suspended run. Every approving or continuing
  // decision keeps the live desk — a mutation approval mid-phase must not
  // reassess the original ask as "new" (that wipes the desk and replants
  // phase 1). Steer, reject, and clarification answers start their own turn.
  const keepsDesk = resumeKeepsCampaignDesk(decision) || mutationDenied;
  const resumeTurnKind = keepsDesk
    ? ("continue" as const)
    : undefined;

  // Same ask, no new text → the sealed direction ballot stands.
  const proceedsWithSealedAsk = keepsDesk && !guidance && !clarifyAnswer;
  if (proceedsWithSealedAsk) {
    hydrateSnapshot = markSealedAssessmentReuse(hydrateSnapshot);
  }

  const result = await executeRuntimeStart({
    start: mergeHostSituationIntoResumeStart({
      carry: readHostSituationCarry(hydrateSnapshot?.slices),
      start: mergeHostPolicyIntoResumeStart({
        carry: readHostPolicyCarry(hydrateSnapshot?.slices),
        overrides: parsed.approvalMode
          ? { approvalMode: parsed.approvalMode }
          : undefined,
        turn: {
          runId: parsed.runId,
          message: executeMessage,
          ...(resumeTurnKind ? { turnKind: resumeTurnKind } : {}),
        },
      }),
    }),
    mode,
    runId: parsed.runId,
    deps: input.deps,
    hydrateSnapshot,
    eventSink: input.eventSink,
    abortSignal: input.abortSignal,
  });

  return runtimeRunResultSchema.parse({
    ...result,
    runId: parsed.runId,
    resumeReenter: plan.reenter,
    gateKind: result.gateKind ?? priorCheckpoint?.suspensionKind,
    planFresh: "fresh" in freshness ? freshness.fresh : result.planFresh,
    planFingerprint:
      ("storePlanFingerprint" in freshness
        ? freshness.storePlanFingerprint
        : undefined) ?? result.planFingerprint,
    reasonCodes: [
      ...result.reasonCodes,
      ...(plan.reasonCodes ?? []),
      ...freshness.reasonCodes,
      ...clearContextCodes,
      ...replateCodes,
      ...steerCodes,
      ...settleCodes,
      ...denyCodes,
      ...(carry ? ["runtime_resume_from_session_carry"] : []),
      ...(priorCheckpoint ? ["runtime_resume_from_gate_checkpoint"] : []),
      "runtime_resume_completed",
    ],
  });
}

/** Decisions that proceed with the suspended run's open desk. */
export function resumeKeepsCampaignDesk(
  decision: NonNullable<RuntimeResumeInput["decision"]> | "continue",
): boolean {
  return decision === "continue" || decision === "approve";
}

function mapResumeDecision(
  decision: NonNullable<RuntimeResumeInput["decision"]> | "continue",
  target?: RuntimeResumeInput["target"],
  conflictAction?: RuntimeResumeInput["conflictAction"],
  authAction?: RuntimeResumeInput["authAction"],
): ResumePlan {
  if (target === "conflict") {
    if (decision === "reject" || conflictAction === "cancel") {
      return resumeCheckpointConflict({ action: "cancel" });
    }
    if (conflictAction === "resync" || decision === "continue") {
      return resumeCheckpointConflict({ action: "resync" });
    }
    return resumeCheckpointConflict({ action: "force" });
  }

  if (target === "auth") {
    if (decision === "reject" || authAction === "cancel") {
      return resumeAuthOrDependency({ action: "cancel" });
    }
    if (authAction === "skip_fallback") {
      return resumeAuthOrDependency({ action: "skip_fallback" });
    }
    return resumeAuthOrDependency({ action: "connected" });
  }

  switch (decision) {
    case "clarify_answer":
      return resumeClarification({
        clarifyOrigin: "decide",
        hasPlanDraft: false,
      });
    case "approve":
      if (target === "mutation" || target === "destructive") {
        return resumeMutationApproval({ approved: true });
      }
      if (target === "external") {
        return resumeExternalSideEffect({ approved: true });
      }
      if (target === "grant") {
        return resumeGrantExpansion({ approved: true });
      }
      return resumePlanDecision({ decision: "approve" });
    case "reject":
      if (target === "mutation" || target === "destructive") {
        return resumeMutationApproval({ approved: false });
      }
      if (target === "external") {
        return resumeExternalSideEffect({ approved: false });
      }
      return resumePlanDecision({ decision: "reject" });
    case "expand_grant":
      return resumeGrantExpansion({ approved: true });
    case "steer":
      return resumePlanDecision({ decision: "steer" });
    case "continue":
    default:
      return resumeContinueDecision({ action: "continue" });
  }
}
