import {
  type PlanArtifact,
  type PlanStrategyDecision,
  type TaskList,
  synthesizePlanArtifactFromAnswer,
} from '../../../shared/planFormat.js';

export interface PlanPersistAfterRun {
  pendingPlan?: PlanArtifact | null;
  pendingPlanStrategy?: PlanStrategyDecision | null;
  pendingTaskList?: TaskList | null;
  completedPlanStepIds?: string[] | null;
  pendingNextActionPrompt?: string | null;
  clearPendingPlan?: boolean;
}

/** Apply pending plan state after a run and return the history persist patch. */
export function applyPlanPersistAfterRun(input: {
  runMode: string;
  resultStatus?: string;
  approvedPlan: boolean;
  clearPendingPlanAfter?: boolean;
  suspensionKind?: string;
  resultPlan?: PlanArtifact;
  resultPlanStrategy?: PlanStrategyDecision;
  resultTaskList?: TaskList;
  resultCompletedIds?: string[];
  resultPendingCount?: number;
  phaseStatus?: string;
  offerNextActionPrompt?: string | null;
  finalAssistant: string;
  setPendingPlan: (plan: PlanArtifact | null) => void;
  setPendingPlanPath: (path: string | null) => void;
  setPendingPlanStrategy: (strategy: PlanStrategyDecision | null) => void;
  setPendingTaskList: (list: TaskList | null) => void;
  setCompletedPlanStepIds: (ids: Set<string>) => void;
  setPendingNextActionPrompt: (prompt: string | null) => void;
}): PlanPersistAfterRun | undefined {
  const usedPlanHandoff = input.approvedPlan && input.runMode === 'agent';
  const phaseStillVisible =
    input.phaseStatus === 'paused' ||
    input.phaseStatus === 'blocked' ||
    input.phaseStatus === 'running';
  const hasOpenSliceWork =
    Boolean(input.offerNextActionPrompt) ||
    (typeof input.resultPendingCount === 'number' &&
      input.resultPendingCount > 0) ||
    Boolean(
      input.resultTaskList?.items.some(
        (item) =>
          item.status === 'pending' ||
          item.status === 'active' ||
          item.status === 'blocked',
      ),
    ) ||
    phaseStillVisible;

  if (input.resultCompletedIds?.length) {
    input.setCompletedPlanStepIds(new Set(input.resultCompletedIds));
  }
  if (input.offerNextActionPrompt) {
    input.setPendingNextActionPrompt(input.offerNextActionPrompt);
  } else if (!hasOpenSliceWork) {
    input.setPendingNextActionPrompt(null);
  }

  const finishedAgentRun =
    input.runMode === 'agent' &&
    input.resultStatus === 'completed' &&
    !hasOpenSliceWork &&
    input.suspensionKind !== 'plan_approval_required';

  if (
    finishedAgentRun ||
    ((usedPlanHandoff || input.clearPendingPlanAfter) && !hasOpenSliceWork)
  ) {
    input.setPendingPlan(null);
    input.setPendingPlanPath(null);
    input.setPendingPlanStrategy(null);
    input.setPendingTaskList(null);
    input.setCompletedPlanStepIds(new Set());
    input.setPendingNextActionPrompt(null);
    return { clearPendingPlan: true };
  }

  const clarifyOrContinue =
    input.suspensionKind === 'clarification_required' ||
    input.suspensionKind === 'continue_required';
  const pendingFromRun = clarifyOrContinue
    ? undefined
    : input.resultPlan ??
      (input.runMode === 'plan'
        ? synthesizePlanArtifactFromAnswer(input.finalAssistant)
        : undefined);

  if (pendingFromRun) {
    input.setPendingPlan(pendingFromRun);
    input.setPendingPlanStrategy(input.resultPlanStrategy ?? null);
    input.setPendingTaskList(input.resultTaskList ?? null);
    return {
      pendingPlan: pendingFromRun,
      pendingPlanStrategy: input.resultPlanStrategy ?? null,
      pendingTaskList: input.resultTaskList ?? null,
      ...(input.resultCompletedIds?.length
        ? { completedPlanStepIds: input.resultCompletedIds }
        : {}),
      ...(input.offerNextActionPrompt
        ? { pendingNextActionPrompt: input.offerNextActionPrompt }
        : hasOpenSliceWork
          ? {}
          : { pendingNextActionPrompt: null }),
    };
  }

  if (hasOpenSliceWork) {
    if (input.resultTaskList) input.setPendingTaskList(input.resultTaskList);
    return {
      ...(input.resultTaskList ? { pendingTaskList: input.resultTaskList } : {}),
      ...(input.resultCompletedIds?.length
        ? { completedPlanStepIds: input.resultCompletedIds }
        : {}),
      ...(input.offerNextActionPrompt
        ? { pendingNextActionPrompt: input.offerNextActionPrompt }
        : {}),
    };
  }

  if (input.resultTaskList || input.offerNextActionPrompt) {
    const deskFinished =
      typeof input.resultPendingCount === 'number' &&
      input.resultPendingCount === 0 &&
      Boolean(input.resultTaskList?.items.length);
    if (deskFinished) {
      input.setPendingTaskList(null);
      input.setPendingNextActionPrompt(null);
      return {
        pendingTaskList: null,
        pendingNextActionPrompt: null,
        ...(input.resultCompletedIds?.length
          ? { completedPlanStepIds: input.resultCompletedIds }
          : {}),
      };
    }
    if (input.resultTaskList) input.setPendingTaskList(input.resultTaskList);
    return {
      ...(input.resultTaskList ? { pendingTaskList: input.resultTaskList } : {}),
      ...(input.resultCompletedIds?.length
        ? { completedPlanStepIds: input.resultCompletedIds }
        : {}),
      ...(input.offerNextActionPrompt
        ? { pendingNextActionPrompt: input.offerNextActionPrompt }
        : hasOpenSliceWork
          ? {}
          : { pendingNextActionPrompt: null }),
    };
  }

  return undefined;
}
