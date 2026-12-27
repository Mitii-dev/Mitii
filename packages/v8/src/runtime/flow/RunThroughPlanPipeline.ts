import {
  runEarlyPipeline,
  type RunEarlyPipelineResult,
} from "./RunEarlyPipeline";
import { planPipeline, type PlanPipelineSketch } from "./steps/7-PlanPipeline";
import { gatesAfterPlan } from "./steps/8-GatesAfterPlan";
import type { RuntimeStartInput } from "../contracts/input/RuntimeStartInput";
import type { RuntimeDependencies } from "../ports/RuntimeDependencies";
import type { StoreSnapshot } from "../helpers/store/StoreSnapshot";
import type { ApplyGateResult } from "../helpers/gates";
import type { RuntimeEventSink } from "../helpers/events/RuntimeEventChannel";
import { pushRuntimeProgressEvents } from "../helpers/events/PushRuntimeProgressEvents";
import type { RuntimeDecisionSketch } from "./steps/5-Decide";
import { decisionProgressFields } from "../helpers/reliability/DecisionProgressFields";
import type { TaskSizeState } from "../helpers/reliability/RunReliability";
import { PLAN_HOLLOW_REJECTION_SLICE } from "../helpers/plan";

export interface RunThroughPlanPipelineResult extends RunEarlyPipelineResult {
  planPipeline: PlanPipelineSketch;
  planGate?: ApplyGateResult;
}

/** P3: early pump (1–6) then plan pipeline + gates-after-plan (7–8). */
export async function runThroughPlanPipeline(input: {
  start: RuntimeStartInput;
  mode?: "ask" | "plan" | "agent";
  runId?: string;
  deps?: RuntimeDependencies;
  hydrateSnapshot?: StoreSnapshot;
  eventSink?: RuntimeEventSink;
}): Promise<RunThroughPlanPipelineResult> {
  const sink = input.eventSink ?? input.deps?.eventSink;
  const deps =
    sink && input.deps
      ? { ...input.deps, eventSink: sink }
      : sink
        ? { eventSink: sink, ...input.deps }
        : input.deps;

  const early = await runEarlyPipeline({
    ...input,
    deps,
  });

  // Reconstitute step context from early result
  const ctx = {
    store: early.store,
    input: input.start,
    mode: input.mode ?? "agent",
    deps,
  };

  // If already suspended (clarify), skip plan
  if (early.gate?.status === "suspended") {
    const skipped = {
      ran: false,
      skippedReason: "already_suspended",
      reasonCodes: ["plan_pipeline_skipped_suspended"],
    } satisfies PlanPipelineSketch;
    early.store.setSlice("planPipeline", skipped);
    return { ...early, planPipeline: skipped };
  }

  // Emit decided before discovery so Desktop shows progress while research runs.
  const decision = early.decision as RuntimeDecisionSketch | undefined;
  const runId = early.store.getStore().runId;
  pushRuntimeProgressEvents(sink, {
    runId,
    at: new Date().toISOString(),
    phase: "decided",
    route: decision?.route,
    ...decisionProgressFields({
      decision,
      taskSize: early.store.getSlice<TaskSizeState>("taskSize"),
      assessment: early.store.getSlice("assessment"),
    }),
  });

  let plan = await planPipeline(ctx);
  // Decide the one internal replan before any gate runs: a gate saves a
  // checkpoint and spends a clarify suspend on the plan being replaced.
  const hollowInternal =
    decision?.planningDepth === "internal" &&
    Boolean(plan.hollowCheck && !plan.hollowCheck.ok);
  if (hollowInternal && !early.store.getSlice("planHollowRetry")) {
    early.store.setSlice("planHollowRetry", true);
    if (plan.planRejection) {
      early.store.setSlice(PLAN_HOLLOW_REJECTION_SLICE, plan.planRejection);
    }
    early.store.setSlice("planArtifact", undefined);
    plan = await planPipeline(ctx);
    plan = {
      ...plan,
      reasonCodes: [...plan.reasonCodes, "plan_hollow_survey_retry"],
    };
    early.store.setSlice("planPipeline", plan);
  }
  const planGate = await gatesAfterPlan(ctx);
  return { ...early, planPipeline: plan, planGate };
}
