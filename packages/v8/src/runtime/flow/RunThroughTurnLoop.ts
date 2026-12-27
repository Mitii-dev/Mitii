import {
  runThroughPlanPipeline,
  type RunThroughPlanPipelineResult,
} from "./RunThroughPlanPipeline";
import {
  enrichContext,
  enrichContextWithRetrieval,
  type ContextBundleSketch,
} from "./steps/9-EnrichContext";
import { turnLoopShell, type TurnLoopSketch } from "./steps/10-TurnLoop";
import { turnLoopWithPorts } from "./steps/10-TurnLoopWithPorts";
import type { RuntimeStartInput } from "../contracts/input/RuntimeStartInput";
import type { GrantSurface } from "../tools/CheckToolAgainstGrant";
import type { RuntimeDependencies } from "../ports/RuntimeDependencies";
import type { StoreSnapshot } from "../helpers/store/StoreSnapshot";
import { pushRuntimeProgressEvents } from "../helpers/events/PushRuntimeProgressEvents";
import type { RuntimeEventSink } from "../helpers/events/RuntimeEventChannel";
import type { RuntimeDecisionSketch } from "./steps/5-Decide";
import { decisionProgressFields } from "../helpers/reliability/DecisionProgressFields";
import { applyTaskSizeBudgetToStore } from "../helpers/reliability/ApplyTaskSizeBudget";
import { ensureExecuteDeskFromPlan } from "../helpers/plan/EnsureExecuteDeskFromPlan";
import { ensureActivePhaseDetail } from "../helpers/plan/EnsureActivePhaseDetail";
import { seedFastPathDesk } from "../helpers/plan/SeedFastPathDesk";
import { narrowExecuteToPlanTargets } from "../helpers/replate/NarrowExecuteToPlanTargets";
import type { PlanArtifact } from "../../modules/planning";
import type { TaskList } from "../../modules/task-list";
import type { ToolEffectClass } from "../tools/ClassifyToolEffect";

export interface RunThroughTurnLoopResult extends RunThroughPlanPipelineResult {
  contextBundle?: ContextBundleSketch;
  turnLoop?: TurnLoopSketch;
}

/** Plan path then enrich + turn-loop (ports when deps.model set). */
export async function runThroughTurnLoop(input: {
  start: RuntimeStartInput;
  mode?: "ask" | "plan" | "agent";
  runId?: string;
  grant?: GrantSurface;
  deps?: RuntimeDependencies;
  hydrateSnapshot?: StoreSnapshot;
  abortSignal?: AbortSignal;
  /** Live sink — emit decided/context/prompt before the turn loop starts. */
  eventSink?: RuntimeEventSink;
  simulatedToolCalls?: Array<{
    toolId: string;
    args?: unknown;
    effect?: ToolEffectClass;
  }>;
}): Promise<RunThroughTurnLoopResult> {
  const sink = input.eventSink ?? input.deps?.eventSink;
  const throughPlan = await runThroughPlanPipeline({
    start: input.start,
    mode: input.mode,
    runId: input.runId,
    deps: input.deps,
    hydrateSnapshot: input.hydrateSnapshot,
    eventSink: sink,
  });

  const runId = throughPlan.store.getStore().runId;
  const decision = throughPlan.decision as RuntimeDecisionSketch | undefined;

  if (throughPlan.gate?.status === "suspended") {
    return throughPlan;
  }
  if (throughPlan.planGate?.status === "suspended") {
    // Plan research already streamed tool events; still stamp decided so the
    // host is not left on "received" when approval pops.
    pushRuntimeProgressEvents(sink, {
      runId,
      at: new Date().toISOString(),
      phase: "decided",
      route: decision?.route ?? "plan",
      ...decisionProgressFields({
        decision,
        taskSize: throughPlan.store.getSlice("taskSize"),
        assessment: throughPlan.store.getSlice("assessment"),
      }),
    });
    return throughPlan;
  }
  // Legacy complete terminal (prefer suspend plan_approval_required — D1 = A).
  // Still stop before the mutate/research turn loop if this path appears.
  if (
    throughPlan.planGate?.status === "completed" &&
    throughPlan.planGate.terminal === "plan_ready_complete"
  ) {
    pushRuntimeProgressEvents(sink, {
      runId,
      at: new Date().toISOString(),
      phase: "decided",
      route: decision?.route ?? "plan",
      ...decisionProgressFields({
        decision,
        taskSize: throughPlan.store.getSlice("taskSize"),
        assessment: throughPlan.store.getSlice("assessment"),
      }),
    });
    return throughPlan;
  }

  // Emit progress before the model turn loop so Desktop is not stuck on
  // "received" for the entire provider round-trip.
  pushRuntimeProgressEvents(sink, {
    runId,
    at: new Date().toISOString(),
    phase: "decided",
    route: decision?.route,
    ...decisionProgressFields({
      decision,
      taskSize: throughPlan.store.getSlice("taskSize"),
      assessment: throughPlan.store.getSlice("assessment"),
    }),
  });

  const ctx = {
    store: throughPlan.store,
    input: input.start,
    mode: input.mode ?? "agent",
    deps: input.deps,
    abortSignal: input.abortSignal,
  };

  applyTaskSizeBudgetToStore(throughPlan.store);
  const approvedPlan = throughPlan.store.getSlice<PlanArtifact>("planArtifact");
  const seeded = seedFastPathDesk({
    planningDepth: decision?.planningDepth,
    route: decision?.route,
    current: throughPlan.store.getSlice<TaskList>("taskList"),
    catalog: input.start.catalog,
    planArtifact: approvedPlan,
  });
  if (seeded.taskList) throughPlan.store.setSlice("taskList", seeded.taskList);
  if (decision?.route === "execute" && approvedPlan) {
    ensureExecuteDeskFromPlan({
      store: throughPlan.store,
      route: "execute",
    });
    await ensureActivePhaseDetail(ctx);
  }
  if (decision?.planningDepth === "internal") {
    const plan = throughPlan.store.getSlice<PlanArtifact>("planArtifact");
    if (plan && decision) {
      const narrowed = narrowExecuteToPlanTargets({ decision, plan });
      throughPlan.store.setSlice("decision", narrowed.decision);
    }
  }

  const contextBundle =
    input.deps?.enrich != null
      ? await enrichContextWithRetrieval(ctx)
      : enrichContext(ctx);

  pushRuntimeProgressEvents(sink, {
    runId,
    at: new Date().toISOString(),
    phase: "context_ready",
  });
  // prompt_ready with real budget is emitted after briefcase pack inside
  // turnLoopWithPorts — avoid an empty stub that blanks the Context Usage UI.

  const turnLoop =
    input.deps?.model != null
      ? await turnLoopWithPorts(ctx, input.deps, { grant: input.grant })
      : turnLoopShell(ctx, {
          grant: input.grant,
          simulatedToolCalls: input.simulatedToolCalls,
        });

  return { ...throughPlan, contextBundle, turnLoop };
}
