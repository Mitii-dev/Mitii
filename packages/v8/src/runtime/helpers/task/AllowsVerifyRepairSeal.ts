/**
 * Route gate for sealing Verification repair into the live desk.
 * Review / answer / clarify / plan must not invent Address verification as Plan Continue.
 */

const NON_SEAL_VERIFY_REPAIR_ROUTES = new Set([
  "repository_answer",
  "direct_answer",
  "answer",
  "clarify",
  "diagnose",
  "plan",
]);

/** True when this decision route may seal a verify-repair desk. */
export function allowsVerifyRepairSeal(route?: string): boolean {
  if (!route) return true;
  return !NON_SEAL_VERIFY_REPAIR_ROUTES.has(route);
}
