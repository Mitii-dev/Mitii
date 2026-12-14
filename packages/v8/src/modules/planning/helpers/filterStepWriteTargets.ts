/**
 * Settlement writes are declared on PlanStep.write (or targetRefs when write
 * is omitted). This helper no longer filters by action text — that heuristic
 * conflated scope paths with mutate targets.
 */
export function filterStepWriteTargets(
  targetRefs: readonly string[],
  _stepText?: string,
): string[] {
  return [...targetRefs];
}
