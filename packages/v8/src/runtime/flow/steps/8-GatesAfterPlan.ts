import { applyGate, evaluateGates } from "../../helpers/gates";
import type { ApplyGateResult } from "../../helpers/gates";
import { resolvePlanExit } from "../../helpers/plan";
import type { PlanArtifact } from "../../../modules/planning";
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
      (planGate === "required_before_execute" || planningDepth === "visible"));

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

  const visibleAgentPlan =
    ctx.mode === "agent" &&
    (decision.route === "plan" || planningDepth === "visible");

  if (hollow && (ctx.mode !== "agent" || visibleAgentPlan)) {
    const verdict = evaluateGates("after_plan", {
      runId: ctx.store.getStore().runId,
      mode: ctx.mode,
      route: decision.route,
      runDisposition: "clarification_required",
      planGate,
      planningDepth,
      hollowPlan: true,
      hasReadyPlan: false,
    });
    if (verdict) {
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
      const enriched: ApplyGateResult = {
        ...result,
        reasonCodes: [
          ...result.reasonCodes,
          ...planExit.reasonCodes,
          "gate_plan_needed_clarify",
        ],
        payload: {
          ...result.payload,
          clarificationPrompt:
            typeof result.payload.clarificationPrompt === "string"
              ? result.payload.clarificationPrompt
              : "Plan needed before building.",
          clarifyOrigin:
            typeof result.payload.clarifyOrigin === "string"
              ? result.payload.clarifyOrigin
              : "hollow_plan",
        },
      };
      ctx.store.setSlice("lastGate", enriched);
      return enriched;
    }
  }

  if (hollow && ctx.mode === "agent" && !visibleAgentPlan) {
    ctx.store.setSlice("lastGate", {
      status: "completed",
      checkpointSaved: false,
      reasonCodes: [
        ...planExit.reasonCodes,
        "gate_hollow_agent_continue",
      ],
      payload: {},
    });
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
    ...(discoveryReadiness ? { discoveryReadiness } : {}),
  });

  if (!verdict) return undefined;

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
  ctx.store.setSlice("lastGate", {
    ...result,
    reasonCodes: [...result.reasonCodes, ...planExit.reasonCodes],
    payload: {
      ...result.payload,
      ...(nextOnApprove ? { nextOnApprove } : {}),
      ...(planExit.kind ? { planExitKind: planExit.kind } : {}),
    },
  });
  return {
    ...result,
    reasonCodes: [...result.reasonCodes, ...planExit.reasonCodes],
    payload: {
      ...result.payload,
      ...(nextOnApprove ? { nextOnApprove } : {}),
      ...(planExit.kind ? { planExitKind: planExit.kind } : {}),
    },
  };
}
