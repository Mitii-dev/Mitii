/** Map plan artifacts and task lists to the plan-follow strip view. */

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
  // Hollow "Change: Change path" → prefer actionSummary / bare intent.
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
  completedPlanStepIds?: ReadonlySet<string>,
): TaskList['items'][number] | undefined {
  if (completedPlanStepIds?.has(step.id)) {
    return {
      id: step.id,
      title: step.intent,
      status: 'done',
    };
  }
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
  const needle = (step.intent || step.actionSummary || '')
    .toLowerCase()
    .slice(0, 48);
  if (!needle) return undefined;
  return taskList.items.find((item) => {
    const hay = `${item.title} ${item.detail ?? ''}`.toLowerCase();
    return hay.includes(needle) || needle.includes(item.title.toLowerCase());
  });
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
    default:
      return 'pending';
  }
}

/** Follow strip from a durable execution checklist (no PlanArtifact needed). */
export function taskListToFollowView(
  taskList: TaskList | null | undefined,
): PlanFollowView | null {
  if (!taskList?.items?.length) return null;
  if (taskList.purpose === 'discovery' || taskList.source === 'discovery') {
    return null;
  }
  const steps = taskList.items.slice(0, 24).map((item) => ({
    id: item.id,
    title: item.title,
    status: planStepStatusFromTask(item.status),
    ...(item.detail ? { detail: item.detail } : {}),
  }));
  return {
    objective: taskList.title ?? 'Campaign checklist',
    title: (taskList.title ?? 'Campaign checklist').slice(0, 120),
    steps,
  };
}

/** Re-export shared desk predicates so desktop UI stays on one SDK surface. */
export {
  isPathDumpTitle,
  isVerifyRepairDesk as isVerifyRepairTaskList,
  isWeakSeededTaskList,
};

export function planArtifactToFollowView(
  plan: PlanArtifact | null,
  running: boolean,
  taskList?: TaskList | null,
  completedPlanStepIds?: ReadonlySet<string>,
  savedPlanPath?: string | null,
): PlanFollowView | null {
  // Verify-repair never owns the Plan strip (Fix verification is a separate offer).
  if (isVerifyRepairDesk(taskList ?? undefined)) {
    if (!plan) return null;
    // fall through to plan artifact steps below
  } else {
    const deskView = taskListToFollowView(taskList);
    if (deskView && !isWeakSeededTaskList(taskList ?? undefined)) return deskView;
  }
  if (!plan) return null;

  // Multi-phase plans: strip shows phases as heavy units (expand = steps).
  if (plan.phases.length > 1) {
    const phaseRows: NonNullable<PlanFollowView['steps']> = [];
    for (const phase of plan.phases) {
      if (/^(discover|explore|investigate|clarify)$/i.test(phase.name.trim())) {
        continue;
      }
      const stepStatuses = phase.steps.map((step) => {
        const matched = matchTaskForPlanStep(
          step,
          taskList,
          completedPlanStepIds,
        );
        return planStepStatusFromTask(matched?.status);
      });
      const allDone =
        stepStatuses.length > 0 &&
        stepStatuses.every((status) => status === 'done' || status === 'skipped');
      const anyActive = stepStatuses.some((status) => status === 'active');
      const anyDone = stepStatuses.some((status) => status === 'done');
      phaseRows.push({
        id: phase.id,
        title: phase.name,
        status: allDone
          ? 'done'
          : anyActive
            ? 'active'
            : anyDone
              ? 'pending'
              : 'pending',
        detail: phase.purpose,
      });
      if (phaseRows.length >= 12) break;
    }
    if (phaseRows.length > 0) {
      const hasProgress = phaseRows.some(
        (step) => step.status === 'active' || step.status === 'done',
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
  }

  const steps: NonNullable<PlanFollowView['steps']> = [];
  for (const phase of plan.phases) {
    for (const step of phase.steps) {
      const matched = matchTaskForPlanStep(
        step,
        taskList,
        completedPlanStepIds,
      );
      steps.push({
        id: step.id,
        title: formatPlanFollowStepTitle(
          phase.name,
          step.intent,
          step.actionSummary,
        ),
        status: planStepStatusFromTask(matched?.status),
        detail: step.actionSummary,
      });
      if (steps.length >= 24) break;
    }
    if (steps.length >= 24) break;
  }
  if (steps.length === 0) return null;
  const hasProgress = steps.some(
    (step) => step.status === 'active' || step.status === 'done',
  );
  if (running && !hasProgress && steps[0]) {
    steps[0] = { ...steps[0], status: 'active' };
  }
  return {
    objective: plan.objective,
    title: plan.objective.slice(0, 120),
    steps,
    ...(savedPlanPath ? { savedPlanPath } : {}),
  };
}
