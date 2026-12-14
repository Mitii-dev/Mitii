/**
 * Ask-mode planning hints — host nudge to switch complex asks into Plan.
 * Heuristic only; never auto-switches mode.
 */

export type AskPlanHintOffer = {
  /** Original ask text to re-submit in Plan mode. */
  prompt: string;
};

/**
 * True when Ask answered something that looks like Plan-scale work.
 */
export function shouldOfferAskPlanHint(input: {
  mode?: string;
  prompt?: string;
  /** Runtime plate depth when present. */
  planningDepth?: string;
  reasonCodes?: readonly string[];
}): boolean {
  if ((input.mode ?? '').toLowerCase() !== 'ask') return false;
  const depth = (input.planningDepth ?? '').toLowerCase();
  if (depth === 'visible') return true;
  const codes = input.reasonCodes ?? [];
  if (
    codes.some(
      (code) =>
        /architecture|visible_plan|task_band_large|migrate|scaffold/i.test(
          code,
        ),
    )
  ) {
    return true;
  }
  const text = input.prompt?.trim() ?? '';
  if (text.length < 48) return false;
  if (
    /\b(architecture|migrat(e|ion)|public\s+api|irreversible|across\s+the\s+(codebase|repository)|multi[- ]?phase|end[- ]to[- ]end|rollout)\b/i.test(
      text,
    )
  ) {
    return true;
  }
  if (
    /\b(?:restructure|reorganize)\b/i.test(text) &&
    /\b(?:project|repo|repository|codebase|folder|directory|structure|layout)\b/i.test(
      text,
    )
  ) {
    return true;
  }
  // Long multi-clause implement briefs.
  if (
    text.length >= 280 &&
    /\b(implement|build|add|create|design|refactor)\b/i.test(text) &&
    (text.match(/\b(and|then|also|plus)\b/gi) ?? []).length >= 3
  ) {
    return true;
  }
  return false;
}

/** Plan-mode re-ask from the original Ask text. */
export function buildSwitchToPlanPrompt(originalAsk: string): string {
  const ask = originalAsk.trim();
  if (!ask) {
    return 'Create an enterprise plan for the prior ask (research → plan MD → stop for Build).';
  }
  return (
    'Create an enterprise plan for this request (research → readiness → plan MD → stop for Build).\n\n' +
    ask
  );
}
