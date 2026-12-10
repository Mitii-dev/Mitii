import type { PlanArtifact, PlanningParsedInput } from "../contracts";
import { discoveryIsGrounded } from "./filterGenericOpenQuestions";

/**
 * After discovery names the files, replace unknown scope and soft clarity.
 */
export function reviseGroundedDimensions(
  plan: PlanArtifact,
  input: PlanningParsedInput,
): PlanArtifact {
  if (!discoveryIsGrounded(input.discoveryBrief)) return plan;
  const changeSteps = plan.phases.flatMap((phase) => phase.steps).length;
  const targets = new Set(
    plan.phases.flatMap((phase) => phase.steps.flatMap((step) => step.targetRefs)),
  );
  return {
    ...plan,
    dimensions: {
      ...plan.dimensions,
      scope:
        plan.dimensions.scope === "unknown"
          ? targets.size > 2
            ? "multi_file"
            : "module"
          : plan.dimensions.scope,
      clarity:
        plan.dimensions.clarity === "partially_clear" ||
        plan.dimensions.clarity === "unclear"
          ? "clear"
          : plan.dimensions.clarity,
      complexity:
        plan.dimensions.complexity === "simple" && changeSteps >= 4
          ? "moderate"
          : plan.dimensions.complexity,
    },
  };
}
