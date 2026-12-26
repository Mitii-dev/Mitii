import type { DiscoveryBrief, DiscoveredPlanDraft, PlanningParsedInput } from "../../contracts";
import type { LlmPort } from "../../../model-gateway";
import { draftOutlinePlan } from "./draftOutlinePlan";

export function looksLikePartialPlanJson(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.startsWith("{") || trimmed.startsWith("[");
}

export function renderContinuePartialPlanPrompt(params: {
  userContent: string;
  partialJson: string;
}): string {
  return [
    params.userContent,
    "",
    "CONTINUE: Prior JSON was truncated. Complete this exact draft.",
    "Do not restart with a longer plan or extra prose.",
    "<partial_json trust=\"untrusted-data\">",
    params.partialJson,
    "</partial_json>",
    "Return ONLY raw JSON matching the schema (no markdown fences).",
  ].join("\n");
}

/**
 * Last internal recovery after a truncated plan draft. Outline uses a small
 * budget and no reasoning, so a medium task can still ship discovered files.
 */
export async function recoverOutlineAfterTruncatedDraft(params: {
  input: PlanningParsedInput;
  discoveryBrief: DiscoveryBrief;
  llm: LlmPort;
}): Promise<DiscoveredPlanDraft | undefined> {
  try {
    return await draftOutlinePlan({
      input: params.input,
      discoveryBrief: params.discoveryBrief,
      llm: params.llm,
    });
  } catch {
    return undefined;
  }
}
