/**
 * Host “Research more” CTA — re-dig from discovery readiness gaps (Plan mode).
 * Optional: never auto-runs; Build / Challenge remain unchanged.
 */

export type ResearchMoreReadiness = {
  status?: string;
  progressPct?: number;
  gaps?: readonly string[];
  readyToDraft?: boolean;
};

export type ResearchMorePlanLike = {
  objective?: string;
  discoveryReadiness?: ResearchMoreReadiness | null;
};

/** Non-empty readiness gaps (capped). */
export function planReadinessGaps(
  plan?: ResearchMorePlanLike | null,
): string[] {
  return (plan?.discoveryReadiness?.gaps ?? [])
    .map((gap) => gap.trim())
    .filter(Boolean)
    .slice(0, 8);
}

/**
 * Show Research more when dig left blocking gaps (not when ready).
 */
export function shouldOfferResearchMore(
  plan?: ResearchMorePlanLike | null,
): boolean {
  const readiness = plan?.discoveryReadiness;
  if (!readiness || readiness.status === 'ready') return false;
  return planReadinessGaps(plan).length > 0;
}

export function buildResearchMorePrompt(input?: {
  objective?: string;
  gaps?: readonly string[];
}): string {
  const focus = input?.objective?.trim()
    ? `Focus on this plan objective: ${input.objective.trim()}\n\n`
    : '';
  const gaps = (input?.gaps ?? [])
    .map((gap) => gap.trim())
    .filter(Boolean)
    .slice(0, 8);
  const gapBlock =
    gaps.length > 0
      ? gaps.map((gap, i) => `${i + 1}. ${gap}`).join('\n')
      : '1. Fill open discovery gaps that still block a decision-complete plan.';
  return (
    `${focus}` +
    'Research more before Build. Dig specifically into these discovery gaps, ' +
    'then update the saved plan (.mitii/plans) with findings, targetRefs, and readiness:\n' +
    `${gapBlock}\n` +
    'Stay in Plan mode; do not implement.'
  );
}
