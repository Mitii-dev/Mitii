/**
 * G6 — second-agent plan review in a fresh chat (host CTA).
 * Does not Build; leaves the original Plan/Build thread intact in history.
 */

export function buildReviewPlanInNewChatPrompt(options?: {
  objective?: string;
  savedPlanPath?: string;
}): string {
  const objective = options?.objective?.trim();
  const savedPath = options?.savedPlanPath?.trim();
  const focus = objective
    ? `Plan objective: ${objective}\n\n`
    : '';
  const pathHint = savedPath
    ? `Read the saved plan at \`${savedPath}\` (and twin JSON under .mitii/plans if present).\n\n`
    : 'Read the latest plan under `.mitii/plans/` (markdown + twin JSON).\n\n';

  return (
    `${focus}` +
    `${pathHint}` +
    'You are a second reviewer with a fresh context. Critically review this plan ' +
    'before Build — do not implement and do not rewrite the whole plan unless a ' +
    'blocker is clear.\n' +
    'Cover:\n' +
    '1. Missing risks, rollback, or verification for the stated objective\n' +
    '2. Steps that are vague, non-idempotent, or unsafe to resume\n' +
    '3. Observed-refs gaps (invented paths / underspecified targets)\n' +
    '4. A short go / no-go with the top 3 fixes for the authoring chat\n' +
    'Stay in Ask mode. Output a review only.'
  );
}
