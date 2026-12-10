const MODE_ONLY = /^implementing the planned changes\.?$/i;

/**
 * Out of scope names neighboring behavior, not the plan-mode instruction.
 */
export function filterPlanOutOfScope(items: readonly string[]): string[] {
  return items.filter((item) => !MODE_ONLY.test(item.trim()));
}
