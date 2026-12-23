import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import type { TaskDirectionAssessment } from "../../contracts/assess/TaskDirectionAssessment";
import type { RunReliability, TaskSizeState } from "./RunReliability";
import { initialTaskSize, isTaskSizeBand } from "./RunReliability";

export function readTaskSizeState(input: {
  stored?: TaskSizeState;
  assessment?: TaskDirectionAssessment;
}): TaskSizeState {
  if (input.stored) return input.stored;
  return initialTaskSize({
    taskBand: input.assessment?.taskBand,
    officerSetBand:
      input.assessment?.taskBandSource === "officer" &&
      isTaskSizeBand(input.assessment?.taskBand),
  });
}

export function stampRunReliability(input: {
  decision?: RuntimeDecisionSketch;
  taskSize?: TaskSizeState;
  status: string;
  reasonCodes?: readonly string[];
  failureCode?: string;
}): RunReliability {
  const taskSize = input.taskSize;
  const planGate =
    input.decision?.planGate === "required_before_execute"
      ? "required_before_execute"
      : input.decision
        ? "none"
        : undefined;
  const planningDepth =
    input.decision?.planningDepth === "internal" ||
    input.decision?.planningDepth === "visible" ||
    input.decision?.planningDepth === "none"
      ? input.decision.planningDepth
      : undefined;

  return {
    ...(input.decision?.plateId ? { plateId: input.decision.plateId } : {}),
    ...(planningDepth ? { planningDepth } : {}),
    ...(planGate ? { planGate } : {}),
    ...(taskSize ? { taskBand: taskSize.band, taskSizeSource: taskSize.source } : {}),
    ...(taskSize?.history?.length
      ? { promotionHistory: taskSize.history }
      : {}),
    outcomeClass: classifyRunOutcome({
      status: input.status,
      reasonCodes: input.reasonCodes ?? [],
      failureCode: input.failureCode,
    }),
  };
}

export function classifyRunOutcome(input: {
  status: string;
  reasonCodes: readonly string[];
  failureCode?: string;
}): RunReliability["outcomeClass"] {
  if (input.status === "completed" || input.status === "partially_completed") {
    return "completed";
  }
  if (input.status === "suspended" || input.status === "cancelled") {
    return undefined;
  }
  const codes = [...input.reasonCodes, input.failureCode ?? ""].join(" ");
  if (/objective_verify_failed|objective_repair/i.test(codes)) {
    return "model_fault";
  }
  if (
    /\b(run_timeout|timed_out|provider_unavailable|provider_failed|provider_infrastructure_unavailable|playwright)\b|executable doesn't exist/i.test(
      codes,
    )
  ) {
    return "environment";
  }
  if (/budget|hard_max|continue_required|wall/i.test(codes)) {
    return "budget_exhausted";
  }
  if (/verify|verification|model|empty_answer/i.test(codes)) {
    return "model_fault";
  }
  return "runtime_bug";
}
