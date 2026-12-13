import type { PlanView } from './protocol';

export interface PlanPhaseRow {
  id: string;
  title: string;
  status: string;
}

function isDiscoverPhase(name: string): boolean {
  return /^(discover|explore|investigate|clarify)$/i.test(name.trim());
}

/** Hide Discover after planning unless it is still execute work or already finished as execute work. */
export function discoverVisibleOnExecuteLine(
  phase: NonNullable<PlanView['phases']>[number],
): boolean {
  if (
    phase.status === 'active' ||
    phase.status === 'paused' ||
    phase.status === 'blocked' ||
    phase.status === 'done'
  ) {
    return true;
  }
  return phase.steps.some((step) => {
    const status = step.status as string;
    if (
      status === 'active' ||
      status === 'paused' ||
      status === 'blocked' ||
      status === 'done'
    ) {
      return true;
    }
    return (step.targetRefs?.length ?? 0) > 0 && status !== 'skipped';
  });
}

export function phaseRowsFromPlan(plan: PlanView): PlanPhaseRow[] {
  if (!plan.phases || plan.phases.length === 0) return [];
  return plan.phases
    .filter((phase) => {
      if (phase.steps.length === 0) return false;
      if (!isDiscoverPhase(phase.name)) return true;
      return discoverVisibleOnExecuteLine(phase);
    })
    .map((phase) => {
      if (phase.status) {
        return {
          id: phase.id,
          title: phase.name,
          status: phase.status,
        };
      }
      const statuses = phase.steps.map((step) => step.status as string);
      const blocked = statuses.some((status) => status === 'blocked');
      const paused = statuses.some((status) => status === 'paused');
      const allDone =
        statuses.length > 0 &&
        statuses.every((status) => status === 'done' || status === 'skipped');
      const active = statuses.some((status) => status === 'active');
      return {
        id: phase.id,
        title: phase.name,
        status: blocked
          ? 'blocked'
          : allDone
            ? 'done'
            : paused
              ? 'paused'
              : active
                ? 'active'
                : 'pending',
      };
    });
}

/** Show the phase line while execute is running, or while a phase is paused or blocked. */
export function planFollowVisible(
  plan: PlanView | null | undefined,
  mode: string,
  running: boolean,
): boolean {
  const pausedOrBlocked = Boolean(
    plan?.phases?.some(
      (phase) =>
        phase.status === 'paused' ||
        phase.status === 'blocked' ||
        phase.steps.some(
          (step) => step.status === 'paused' || step.status === 'blocked',
        ),
    ),
  );
  return (
    Boolean(plan?.phases?.length) &&
    (mode === 'plan' || mode === 'agent') &&
    (running || pausedOrBlocked)
  );
}
