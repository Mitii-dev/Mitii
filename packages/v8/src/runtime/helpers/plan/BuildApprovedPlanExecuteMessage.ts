import type { PlanArtifact } from "../../../modules/planning";

/**
 * Build turns an approved plan into the current request.
 * Planning-only limits from the original ask stay as context and do not
 * govern the implementation turn.
 */
export function buildApprovedPlanExecuteMessage(input: {
  originalMessage: string;
  objective?: string;
}): string {
  const original = input.originalMessage.trim();
  if (/^implement the approved plan\b/i.test(original)) return original;
  const objective = input.objective?.trim();
  return [
    "Implement the approved plan.",
    objective ? `Objective: ${objective}` : "",
    "The approved plan authorizes implementation of its phases on this turn.",
    original ? `Original request:\n${original}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Execute turns that carry a plan artifact implement that approved plan. */
export function executeMessageForApprovedPlan(input: {
  message: string;
  route: string;
  plan?: PlanArtifact;
}): string {
  if (!input.plan || input.route !== "execute") return input.message;
  return buildApprovedPlanExecuteMessage({
    originalMessage: input.message,
    objective: input.plan.objective,
  });
}
