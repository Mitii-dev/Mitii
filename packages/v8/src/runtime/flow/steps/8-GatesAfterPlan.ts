import { applyGate, evaluateGates } from "../../helpers/gates";
import type { ApplyGateResult } from "../../helpers/gates";
import { resolvePlanExit } from "../../helpers/plan";
import type {
  DiscoveryBrief,
  PlanArtifact,
  PlanClarifyDraft,
  PlanStrategyDecision,
} from "../../../modules/planning";
import {
  afterPlanClarifyFlags,
  amendMessageWithClarification,
  buildAfterPlanClarificationPayload,
  clarifyCapReached,
  persistClarificationGatePayload,
  recommendedClarificationLabel,
} from "../../helpers/clarification";
import { isUnattendedOrigin } from "../../helpers/admission";
import type { SituationPack } from "../../contracts/orient/SituationPack";
import type { RuntimeDecisionSketch } from "./5-Decide";
import type { PlanPipelineSketch } from "./7-PlanPipeline";
import type { StepContext } from "./StepContext";

/**
 * Step 8 — gates after plan (plan_approval_required, clarify-from-plan, etc.).
 * Exit policy from resolvePlanExit (S3A-EXIT) stamps reason codes; hub still owns I/O.
 */
export async function gatesAfterPlan(
  ctx: StepContext,
): Promise<ApplyGateResult | undefined> {
  const decision = ctx.store.getSlice<RuntimeDecisionSketch>("decision");
  const plan = ctx.store.getSlice<PlanPipelineSketch>("planPipeline");
  if (!decision || !plan?.ran) {
    return undefined;
  }

  const planGate =
    decision.planGate === "required_before_execute"
      ? ("required_before_execute" as const)
      : ("none" as const);
  const planningDepth =
    decision.planningDepth === "visible" ||
    decision.planningDepth === "internal"
      ? decision.planningDepth
      : ("none" as const);

  const planArtifact = ctx.store.getSlice<PlanArtifact>("planArtifact");
  const allSteps = planArtifact?.phases.flatMap((phase) => phase.steps) ?? [];
  const targetedSteps = allSteps.filter(
    (step) => (step.targetRefs?.length ?? 0) > 0,
  ).length;
  const changeNamedTargetedSteps =
    planArtifact?.phases
      .filter((phase) =>
        /change|implement|build|edit|fix|apply/i.test(phase.name),
      )
      .flatMap((phase) => phase.steps)
      .filter((step) => (step.targetRefs?.length ?? 0) > 0).length ?? 0;
  const draftedStatus =
    plan.planningStatus === "drafted" ||
    plan.planningStatus === "validated" ||
    plan.planningStatus === "compacted";
  const planMode = ctx.mode === "plan" || decision.route === "plan";

  const planModeReady =
    planMode &&
    Boolean(planArtifact) &&
    (changeNamedTargetedSteps >= 1 ||
      targetedSteps >= 1 ||
      allSteps.length >= 1 ||
      draftedStatus ||
      Boolean(planArtifact?.objective?.trim()) ||
      plan.planExit?.kind === "complete_plan_ready");

  // Hollow plans must not become Plan ready. Concrete visible plans await Build.
  const hollow =
    Boolean(plan.hollowCheck && !plan.hollowCheck.ok) ||
    (!planArtifact &&
      (planGate === "required_before_execute" ||
        planningDepth === "visible" ||
        planningDepth === "internal"));

  const hasReadyPlan = Boolean(planArtifact) && !hollow;

  const planExit =
    (planMode || planModeReady) && !hollow
      ? resolvePlanExit({
          mode: ctx.mode,
          route: decision.route,
          planGate,
          planningDepth,
          hollow: false,
          planRan: true,
        })
      : (plan.planExit ??
        resolvePlanExit({
          mode: ctx.mode,
          route: decision.route,
          planGate,
          planningDepth,
          hollow,
          planRan: true,
        }));

  if (hollow && ctx.mode === "plan") {
    ctx.store.setSlice("lastGate", {
      status: "completed",
      checkpointSaved: false,
      reasonCodes: [...planExit.reasonCodes, "gate_hollow_plan_not_ready"],
      payload: {},
    });
    return undefined;
  }

  const pack = ctx.store.getSlice<SituationPack>("situationPack");
  const clarifyDraft = ctx.store.getSlice<PlanClarifyDraft>("clarifyDraft");
  const planStrategy = ctx.store.getSlice<PlanStrategyDecision>("planStrategy");
  const forkFlags = afterPlanClarifyFlags({
    mode: ctx.mode,
    route: decision.route,
    planningDepth,
    message: ctx.input.message,
    query: pack?.request?.text ?? pack?.requestText,
    clarifyDraft,
    planStrategy,
    planArtifact,
  });

  const sealedAgentPlan =
    ctx.mode === "agent" &&
    (decision.route === "plan" ||
      planningDepth === "visible" ||
      planningDepth === "internal");

  if (hollow && (ctx.mode !== "agent" || sealedAgentPlan)) {
    const verdict = evaluateGates("after_plan", {
      runId: ctx.store.getStore().runId,
      mode: ctx.mode,
      route: decision.route,
      runDisposition: "clarification_required",
      planGate,
      planningDepth,
      hollowPlan: true,
      hasReadyPlan: false,
      ...forkFlags,
    });
    if (verdict) {
      const capped = maybeAssumeClarifyCap(ctx, verdict.payload.clarifyOrigin);
      if (capped) return undefined;
      const result = await applyGate(
        verdict,
        {
          runId: ctx.store.getStore().runId,
          requestId: ctx.input.runId ?? ctx.store.getStore().runId,
        },
        {
          checkpointStore: ctx.deps?.checkpointStore,
          storeSnapshot: ctx.store.snapshot(),
        },
      );
      const card = buildAfterPlanClarificationPayload({
        origin: "hollow_plan",
        clarifyDraft,
        hollowFindings: planArtifact?.openQuestions,
        ask: pack?.request?.text ?? pack?.requestText ?? ctx.input.message,
        planArtifact,
        discoveryBrief: ctx.store.getSlice<DiscoveryBrief>("discoveryBrief"),
      });
      const enriched: ApplyGateResult = {
        ...result,
        reasonCodes: [
          ...result.reasonCodes,
          ...planExit.reasonCodes,
          "gate_plan_needed_clarify",
        ],
        payload: {
          ...result.payload,
          ...(card
            ? persistClarificationGatePayload({
                store: ctx.store,
                origin: "hollow_plan",
                payload: card,
              })
            : {
                clarificationPrompt: "How should I repair this plan before building?",
                clarifyOrigin: "hollow_plan",
              }),
        },
      };
      ctx.store.setSlice("lastGate", enriched);
      return enriched;
    }
  }

  if (planExit.kind === "continue_internal") {
    ctx.store.setSlice("lastGate", {
      status: "completed",
      checkpointSaved: false,
      reasonCodes: [...planExit.reasonCodes, "gate_after_plan_continue_internal"],
      payload: {},
    });
    return undefined;
  }

  const discoveryReadiness = planArtifact?.discoveryReadiness
    ? {
        status: planArtifact.discoveryReadiness.status,
        progressPct: planArtifact.discoveryReadiness.progressPct,
        gaps: planArtifact.discoveryReadiness.gaps,
        readyToDraft:
          planArtifact.discoveryReadiness.status === "ready" ||
          planArtifact.discoveryReadiness.progressPct >= 75,
      }
    : undefined;

  const verdict = evaluateGates("after_plan", {
    runId: ctx.store.getStore().runId,
    mode: ctx.mode,
    route: decision.route,
    runDisposition: decision.runDisposition,
    planGate,
    planningDepth,
    hasReadyPlan,
    ...forkFlags,
    ...(discoveryReadiness ? { discoveryReadiness } : {}),
  });

  if (!verdict) return undefined;

  if (
    verdict.action === "suspend" &&
    verdict.kind === "clarification_required"
  ) {
    const origin =
      typeof verdict.payload.clarifyOrigin === "string"
        ? verdict.payload.clarifyOrigin
        : undefined;
    if (maybeAssumeClarifyCap(ctx, origin)) return undefined;
  }

  const result = await applyGate(
    verdict,
    {
      runId: ctx.store.getStore().runId,
      requestId: ctx.input.runId ?? ctx.store.getStore().runId,
    },
    {
      checkpointStore: ctx.deps?.checkpointStore,
      storeSnapshot: ctx.store.snapshot(),
    },
  );
  const nextOnApprove =
    planExit.nextOnApprove ??
    (typeof result.payload?.nextOnApprove === "string"
      ? result.payload.nextOnApprove
      : undefined);
  const origin =
    typeof result.payload.clarifyOrigin === "string"
      ? result.payload.clarifyOrigin
      : undefined;
  const card =
    result.kind === "clarification_required"
      ? buildAfterPlanClarificationPayload({
          origin,
          clarifyDraft,
          discoveryReadiness,
          ask: pack?.request?.text ?? pack?.requestText ?? ctx.input.message,
          planArtifact,
          discoveryBrief: ctx.store.getSlice<DiscoveryBrief>("discoveryBrief"),
        })
      : undefined;
  const payload = {
    ...result.payload,
    ...(nextOnApprove ? { nextOnApprove } : {}),
    ...(planExit.kind ? { planExitKind: planExit.kind } : {}),
    ...(card && origin
      ? persistClarificationGatePayload({
          store: ctx.store,
          origin,
          payload: card,
        })
      : {}),
  };
  ctx.store.setSlice("lastGate", {
    ...result,
    reasonCodes: [...result.reasonCodes, ...planExit.reasonCodes],
    payload,
  });
  return {
    ...result,
    reasonCodes: [...result.reasonCodes, ...planExit.reasonCodes],
    payload,
  };
}

/**
 * Assume the recommended answer when nobody will answer: the clarify cap is
 * reached, or an unattended run hit a card about its internal plan. Visible
 * plans still stop cleanly for unattended runs, which cannot Build them.
 */
function maybeAssumeClarifyCap(
  ctx: StepContext,
  origin: unknown,
): boolean {
  const unattendedInternal =
    isUnattendedOrigin(ctx.input.origin) &&
    ctx.store.getSlice<RuntimeDecisionSketch>("decision")?.planningDepth === "internal";
  if (!clarifyCapReached(ctx.store) && !unattendedInternal) return false;
  const card = buildAfterPlanClarificationPayload({
    origin: typeof origin === "string" ? origin : undefined,
    clarifyDraft: ctx.store.getSlice("clarifyDraft"),
    ask: ctx.input.message,
    planArtifact: ctx.store.getSlice<PlanArtifact>("planArtifact"),
    discoveryBrief: ctx.store.getSlice<DiscoveryBrief>("discoveryBrief"),
  });
  ctx.input.message = amendMessageWithClarification(
    ctx.input.message,
    card
      ? recommendedClarificationLabel(card)
      : "Proceed with the recommended option",
  );
  return true;
}
