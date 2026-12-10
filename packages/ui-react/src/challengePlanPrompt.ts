/**
 * G3 / D23 — fixed plan-mode challenge prompt (host CTA).
 * Stays optional: never auto-runs; Build remains unchanged.
 */

export function buildChallengePlanPrompt(objective?: string): string {
  const focus = objective?.trim()
    ? `Focus on this plan objective: ${objective.trim()}\n\n`
    : '';
  return (
    `${focus}` +
    'Challenge the current plan before Build. Stress-test it as a staff review:\n' +
    '1. What breaks first if assumptions are wrong?\n' +
    '2. What is the single riskiest step, and why?\n' +
    '3. Which alternatives were rejected, and why keep the chosen approach?\n' +
    '4. Where are decisions still TBD or underspecified for an implementer?\n' +
    'Update the saved plan (.mitii/plans) only where decisions change — risks, ' +
    'assumptions, alternatives, openQuestions, or phase steps. Stay in Plan mode; do not implement.'
  );
}
