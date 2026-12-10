import type { DiscoveredPlanDraft, PlanningParsedInput } from "../contracts";
import { assessPlanGrounding } from "./assessPlanGrounding";

/**
 * Attach grounding failures to a quality retry so the next draft uses observed evidence.
 */
export function renderGroundingRetryPrompt(
  base: string,
  draft: DiscoveredPlanDraft,
  input: PlanningParsedInput,
): string {
  const grounding = assessPlanGrounding(draft, input.discoveryBrief);
  if (grounding.ok) return base;
  return [
    base,
    "",
    '<grounding_failures trust="engine">',
    JSON.stringify({ reasonCodes: grounding.reasonCodes }),
    "Use sampled record values, declared flags, and paths exactly as discovery observed them.",
    "</grounding_failures>",
  ].join("\n");
}
