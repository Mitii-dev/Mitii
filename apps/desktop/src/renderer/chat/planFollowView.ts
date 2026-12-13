/** Map plan artifacts and task lists to the compact phase-follow view. */

import {
  isPathDumpTitle,
  isVerifyRepairDesk,
  isWeakSeededTaskList,
} from '../../shared/hostOffer.js';
import { type TaskList, type PlanArtifact } from '../../shared/planFormat.js';
import { type PlanFollowStepStatus, type PlanFollowView } from './PlanFollowStrip.js';

export function formatPlanFollowStepTitle(
  phaseName: string,
  intent: string,
  actionSummary?: string,
): string {
  const phase = phaseName.trim();
  const stepIntent = intent.trim();
  const summary = actionSummary?.trim() ?? '';
  if (/^change$/i.test(phase) && /^change\b/i.test(stepIntent)) {
    return summary || stepIntent;
  }
  if (phase && stepIntent) return `${phase}: ${stepIntent}`;
  return stepIntent || summary || phase || 'Step';
}

export function matchTaskForPlanStep(
  step: {
    id: string;
    intent: string;
    actionSummary?: string;
    targetRefs?: string[];
  },
  taskList: TaskList | null | undefined,
  _completedPlanStepIds?: ReadonlySet<string>,
): TaskList['items'][number] | undefined {
  if (!taskList?.items.length) return undefined;
  const byRef = taskList.items.find(
    (item) => item.sourceRef === step.id || item.id === step.id,
  );
  if (byRef) return byRef;
  const refs = new Set(
    (step.targetRefs ?? []).map((path) => path.replace(/\\/g, '/').toLowerCase()),
  );
  if (refs.size > 0) {
    const byWrite = taskList.items.find((item) =>
      (item.write ?? []).some((path) =>
        refs.has(path.replace(/\\/g, '/').toLowerCase()),
      ),
    );
    if (byWrite) return byWrite;
  }
  return undefined;
}

export function planStepStatusFromTask(
  taskStatus: string | undefined,
): PlanFollowStepStatus {
  switch ((taskStatus ?? '').toLowerCase()) {
    case 'done':
    case 'completed':
      return 'done';
    case 'active':
    case 'in_progress':
    case 'running':
      return 'active';
    case 'skipped':
      return 'skipped';
    case 'blocked':
      return 'blocked';
    case 'paused':
      return 'paused';
    default:
      return 'pending';
  }
}

/** Desk titles never own the plan surface. */
export function taskListToFollowView(
  taskList: TaskList | null | undefined,
): PlanFollowView | null {
  void taskList;
  return null;
}

export {
  isPathDumpTitle,
  isVerifyRepairDesk as isVerifyRepairTaskList,
  isWeakSeededTaskList,
};

function isDiscoverPhase(name: string): boolean {
  return /^(discover|explore|investigate|clarify)$/i.test(name.trim());
}

function discoverVisibleOnExecuteLine(
  phase: PlanArtifact['phases'][number],
  taskList: TaskList | null | undefined,
  progress?: {
    activePhaseId?: string;
    completedPhaseIds?: string[];
    phases?: Array<{ id: string; status: string }>;
  } | null,
): boolean {
  const hostPhase = progress?.phases?.find((entry) => entry.id === phase.id);
  if (
    progress?.activePhaseId === phase.id ||
    progress?.completedPhaseIds?.includes(phase.id) ||
    hostPhase?.status === 'active' ||
    hostPhase?.status === 'paused' ||
    hostPhase?.status === 'blocked' ||
    hostPhase?.status === 'done'
  ) {
    return true;
  }
  return phase.steps.some((step) => {
    const matched = matchTaskForPlanStep(step, taskList);
    const status = planStepStatusFromTask(matched?.status);
    const hasTargets = (step.targetRefs ?? []).length > 0;
    if (status === 'active' || status === 'paused' || status === 'blocked') {
      return true;
    }
    return hasTargets && status !== 'skipped';
  });
}

export function planArtifactToFollowView(
  plan: PlanArtifact | null,
  running: boolean,
  taskList?: TaskList | null,
  _completedPlanStepIds?: ReadonlySet<string>,
  savedPlanPath?: string | null,
  progress?: {
    activePhaseId?: string;
    completedPhaseIds?: string[];
    phaseStatus?: string;
    phases?: Array<{ id: string; status: string }>;
  } | null,
): PlanFollowView | null {
  if (!plan) return null;

  const completedPhases = new Set(progress?.completedPhaseIds ?? []);
  const phaseRows: NonNullable<PlanFollowView['steps']> = [];
  for (const phase of plan.phases) {
    if (phase.steps.length === 0) continue;
    if (
      isDiscoverPhase(phase.name) &&
      !discoverVisibleOnExecuteLine(phase, taskList, progress)
    ) {
      continue;
    }
    const stepStatuses = phase.steps.map((step) => {
      const matched = matchTaskForPlanStep(step, taskList);
      return planStepStatusFromTask(matched?.status);
    });
    const hostPhase = progress?.phases?.find((entry) => entry.id === phase.id);
    const hostOwnsProgress = Boolean(
      progress?.activePhaseId ||
        (progress?.completedPhaseIds?.length ?? 0) > 0 ||
        (progress?.phases?.length ?? 0) > 0 ||
        progress?.phaseStatus,
    );
    const blocked = hostOwnsProgress
      ? hostPhase?.status === 'blocked' ||
        (progress?.activePhaseId === phase.id &&
          progress?.phaseStatus === 'blocked')
      : stepStatuses.some((status) => status === 'blocked');
    const allDone = hostOwnsProgress
      ? hostPhase?.status === 'done' || completedPhases.has(phase.id)
      : stepStatuses.length > 0 &&
        stepStatuses.every((status) => status === 'done' || status === 'skipped');
    const active = hostOwnsProgress
      ? progress?.activePhaseId === phase.id ||
        hostPhase?.status === 'active' ||
        hostPhase?.status === 'paused'
      : stepStatuses.some((status) => status === 'active') ||
        (!allDone &&
          phaseRows.every(
            (row) => row.status === 'done' || row.status === 'skipped',
          ));
    let status: PlanFollowStepStatus = 'pending';
    if (blocked && hostPhase?.status !== 'done') status = 'blocked';
    else if (allDone) status = 'done';
    else if (
      active &&
      (progress?.phaseStatus === 'paused' || hostPhase?.status === 'paused')
    ) {
      status = 'paused';
    } else if (active && progress?.phaseStatus === 'blocked') status = 'blocked';
    else if (active) status = 'active';
    phaseRows.push({
      id: phase.id || phase.name,
      title: phase.name,
      status,
      detail: phase.purpose,
    });
    if (phaseRows.length >= 12) break;
  }
  if (phaseRows.length === 0) return null;
  if (phaseRows.every((row) => row.status === 'done' || row.status === 'skipped')) {
    return null;
  }
  const hasProgress = phaseRows.some(
    (step) =>
      step.status === 'active' ||
      step.status === 'done' ||
      step.status === 'paused' ||
      step.status === 'blocked',
  );
  if (running && !hasProgress && phaseRows[0]) {
    phaseRows[0] = { ...phaseRows[0], status: 'active' };
  }
  return {
    objective: plan.objective,
    title: plan.objective.slice(0, 120),
    steps: phaseRows,
    ...(savedPlanPath ? { savedPlanPath } : {}),
  };
}
