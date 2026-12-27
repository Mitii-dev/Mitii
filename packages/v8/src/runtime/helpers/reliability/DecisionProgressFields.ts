import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import {
  DIRECTION_REASON_CODES_MAX,
  type DecisionDirection,
} from "../../contracts/host/output/RunEventDiagnostics";
import type { TaskSizeState } from "./RunReliability";

const DIRECTION_FALLBACK_CODE = "assess_llm_fallback_deterministic";

type AssessmentSlice = {
  primaryTaskIntent?: string;
  interactionIntent?: string;
  reasonCodes?: readonly string[];
};

export function decisionProgressFields(input: {
  decision?: RuntimeDecisionSketch;
  taskSize?: TaskSizeState;
  assessment?: AssessmentSlice;
}): {
  plateId?: string;
  planningDepth?: "none" | "internal" | "visible";
  planGate?: "none" | "required_before_execute";
  taskBand?: "small" | "medium" | "large";
  taskSizeSource?: "officer" | "agent" | "tripwire" | "default";
  direction?: DecisionDirection;
} {
  const depth = input.decision?.planningDepth;
  const planningDepth =
    depth === "none" || depth === "internal" || depth === "visible"
      ? depth
      : undefined;
  const planGate =
    input.decision?.planGate === "required_before_execute"
      ? "required_before_execute"
      : input.decision
        ? "none"
        : undefined;
  const direction = decisionDirection(input.assessment);
  return {
    ...(input.decision?.plateId ? { plateId: input.decision.plateId } : {}),
    ...(planningDepth ? { planningDepth } : {}),
    ...(planGate ? { planGate } : {}),
    ...(input.taskSize
      ? { taskBand: input.taskSize.band, taskSizeSource: input.taskSize.source }
      : {}),
    ...(direction ? { direction } : {}),
  };
}

function decisionDirection(
  assessment: AssessmentSlice | undefined,
): DecisionDirection | undefined {
  const intent = assessment?.primaryTaskIntent?.trim();
  if (!intent) return undefined;
  const codes = (assessment?.reasonCodes ?? []).filter(
    (code) => typeof code === "string" && code.trim().length > 0,
  );
  const interaction = assessment?.interactionIntent?.trim();
  const assessorCodes = codes.filter((code) => code.startsWith("assess_"));
  const ballotCodes = codes.filter((code) => !code.startsWith("assess_"));
  return {
    primaryTaskIntent: intent.slice(0, 40),
    ...(interaction ? { interactionIntent: interaction.slice(0, 40) } : {}),
    fallback: codes.includes(DIRECTION_FALLBACK_CODE),
    reasonCodes: [...assessorCodes, ...ballotCodes]
      .slice(0, DIRECTION_REASON_CODES_MAX)
      .map((code) => code.slice(0, 80)),
  };
}
