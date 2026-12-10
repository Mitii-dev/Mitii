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
  });

  const plan = await planPipeline(ctx);
  const planGate = await gatesAfterPlan(ctx);
  return { ...early, planPipeline: plan, planGate };
}
