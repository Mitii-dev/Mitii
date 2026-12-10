/**
 * Enrichment-tail planning / discovery / post-plan gates.
 */
import type { ExecutionDecision } from "../../../modules/decision-policy";
import {
  inferPlanStrategyFromArtifact,
  serializePlanForPrompt,
  type PlanArtifact,
  type PlanStrategyDecision,
} from "../../../modules/planning";
import type {
  PromptInstructions,
  PromptRepositoryContext,
} from "../../../modules/prompt-construction";
import type { UserRequestEnvelope } from "../../../modules/request-intake";
import type { RequestUnderstandingResult } from "../../../modules/request-understanding";
import type { WindowPolicy } from "../../../modules/window-budget";

import { recordPlanEvidence } from "../actions";
import {
  refineExecutionSeedFromPlan,
  isExecutionSeedTrusted,
} from "../modules/execution-seed";
import type {
  AgentEngineStartInput,
  AgentReasonCode,
  AgentRunResult,
  AgentRunStatus,
  RunEvidence,
} from "../contracts";
import type { EventBus } from "../internal/EventBus";
import type { RunBudgetTracker } from "../internal/RunBudget";
import type { TaskListRef } from "../internal/taskListRuntime";
import type { AgentEngineRuntime } from "./runtime";
import type { ExecuteStartSharedState } from "./executeStartEarlyPipeline";
import type { StartEnrichmentOutcome } from "./executeStartEnrichmentTypes";
/**
 * W6 / C2 — live dig/draft lives in runtime steps 7–8 only.
 * Engine enrichment carries an approved plan or skips; it must not race
 * a second discovery/draft against the runtime shell.
 * `runLiveEnrichmentPlanning` remains exported for fat/thin smoke imports
 * and test-only direct calls — not wired from executeStart.
 */

export async function runEnrichmentPlanning(params: {
  runtime: AgentEngineRuntime;
  runId: string;
  input: AgentEngineStartInput;
  bus: EventBus;
  signal: AbortSignal;
  windowPolicy: WindowPolicy;
  budget: RunBudgetTracker;
  reasonCodes: AgentReasonCode[];
  warnings: string[];
  startedMs: number;
  shared: ExecuteStartSharedState;
  taskListRef: TaskListRef;
  runEvidence: RunEvidence;
  syncTaskListOnce: () => void;
  envelope: UserRequestEnvelope;
  candidateRelativePaths: string[];
  approvedPlan?: PlanArtifact;
  approvedPlanStrategy?: PlanStrategyDecision;
  skipPlanGate: boolean;
  planSource?: "host_carry" | "resume_approval";
  finish: (partial: {
    status: AgentRunStatus;
    route?: AgentRunResult["route"];
    planningDepth?: AgentRunResult["planningDepth"];
    answer?: string;
    plan?: AgentRunResult["plan"];
    suspension?: AgentRunResult["suspension"];
    pinnedState?: import("../../../modules/repository-state").RepositoryStateReference;
    reasonCodes?: AgentReasonCode[];
    warnings?: string[];
    error?: { code: string; message: string };
  }) => AgentRunResult;
  understanding: RequestUnderstandingResult;
  decision: ExecutionDecision;
  repositoryContext: PromptRepositoryContext | undefined;
  contextPaths: string[];
  selectedSkills: PromptInstructions["skills"];
}): Promise<{ planText: string | undefined; terminal?: StartEnrichmentOutcome }> {
  const {
    runtime,
    reasonCodes,
    shared,
    runEvidence,
    approvedPlan,
    approvedPlanStrategy,
    planSource,
    decision,
  } = params;

  // --- Planning (optional) ---
  // Agent execute / Build handoff: carry approved plan as-is.
  // Plan-mode re-dig/refine is owned by runtime steps 7–8 (W6 / C2).
  if (approvedPlan && params.envelope.mode !== "plan") {
    shared.runPlan = approvedPlan;
    shared.runPlanStrategy =
      approvedPlanStrategy ?? inferPlanStrategyFromArtifact(approvedPlan);
    const planText = serializePlanForPrompt(approvedPlan, shared.runPlanStrategy);
    recordPlanEvidence(runEvidence, approvedPlan);
    runtime.emitEvidenceUpdated(params.bus, params.runId, runEvidence);
    // Resume-from-approval restarts start — promote plan paths so mutate
    // lock is not stuck on the pre-plan weak seed from a pathless prompt.
    const promoted = refineExecutionSeedFromPlan({
      seed: shared.executionSeed,
      plan: approvedPlan,
    });
    if (isExecutionSeedTrusted(promoted)) {
      if (
        !shared.executionSeed ||
        shared.executionSeed.confidence !== "trusted" ||
        promoted.paths.join("\0") !== shared.executionSeed.paths.join("\0")
      ) {
        shared.executionSeed = promoted;
        reasonCodes.push("execution_seed_from_plan");
      }
    }
    if (planSource === "host_carry") {
      reasonCodes.push("plan_drafted", "plan_carried");
    } else {
      reasonCodes.push("plan_drafted", "plan_approved");
    }
    return { planText };
  }

  // W6 / C2 — do not dig/draft here. Production hosts use the runtime shell.
  if (runtime.deps.planning && decision.planningDepth !== "none") {
    reasonCodes.push("plan_orchestration_runtime_owned", "plan_skipped");
    return { planText: undefined };
  }

  reasonCodes.push("plan_skipped");
  if (decision.reasonCodes.includes("fast_path_explicit_paths")) {
    // No plan and no discovery pass: the execution seed binds the named
    // paths and the mutate loop starts immediately.
    reasonCodes.push("fast_path_plan_skipped");
  }
  return { planText: undefined };
}
