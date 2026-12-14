/**
 * W8 / D13 — map Officer taskSize (+ scope/complexity) onto Plan bands.
 * taskSize stays small|medium|large at the Officer boundary; bands add very_big.
 */

export const PLAN_BANDS = ["normal", "medium", "big", "very_big"] as const;
export type PlanBand = (typeof PLAN_BANDS)[number];

export type ResolvePlanBandInput = {
  taskSize?: string;
  scope?: string;
  complexity?: string;
  primaryIntent?: string;
};

/**
 * Resolve Plan effort/outline band from evidence.
 * very_big: large + (multi_package | architecture | migrate-like intent).
 */
export function resolvePlanBand(input: ResolvePlanBandInput): PlanBand {
  const size = (input.taskSize ?? "small").trim().toLowerCase();
  const scope = (input.scope ?? "").trim().toLowerCase();
  const complexity = (input.complexity ?? "").trim().toLowerCase();
  const intent = (input.primaryIntent ?? "").trim().toLowerCase();

  if (size === "small") return "normal";
  if (size === "medium") return "medium";

  if (size === "large" || size === "xlarge") {
    const veryBigScope =
      scope.includes("multi_package") ||
      scope.includes("repo") ||
      scope.includes("workspace");
    const veryBigIntent =
      intent.includes("architecture") ||
      intent.includes("migrat") ||
      intent.includes("rewrite");
    const veryBigComplexity =
      complexity === "complex" || complexity === "very_complex";
    if (veryBigScope || veryBigIntent || (veryBigComplexity && veryBigScope)) {
      return "very_big";
    }
    return "big";
  }

  return "medium";
}
