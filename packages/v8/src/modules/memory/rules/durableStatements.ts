/** Durable user statements that should persist immediately. */
export const DURABLE_STATEMENT_PATTERNS: readonly RegExp[] = [
  /\bremember(?:\s+that)?\b/i,
  /\blogs?\s+(?:are|live|is)\s+(?:in|at|under)\b/i,
  /\b(?:current run|plans?|history|model[- ]io)\s+(?:are|is|live)\s+(?:in|at|under)\b/i,
  /\balways\s+(?:look at|use|check|run)\b/i,
  /\bnever\s+(?:use|edit|touch|commit)\b/i,
  /\b(?:i\s+)?prefer\b/i,
];

export function isDurableUserStatement(message: string): boolean {
  const text = message.trim();
  if (text.length < 8 || text.length > 1_000) {
    return false;
  }
  if (/[?？]\s*$/.test(text)) {
    return false;
  }
  return DURABLE_STATEMENT_PATTERNS.some((pattern) => pattern.test(text));
}
