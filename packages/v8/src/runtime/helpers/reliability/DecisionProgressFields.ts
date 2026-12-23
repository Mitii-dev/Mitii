import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import type { TaskSizeState } from "./RunReliability";

export function decisionProgressFields(input: {
  decision?: RuntimeDecisionSketch;
  taskSize?: TaskSizeState;
}): {
  plateId?: string;
  planningDepth?: "none" | "internal" | "visible";
  planGate?: "none" | "required_before_execute";
  taskBand?: "small" | "medium" | "large";
  taskSizeSource?: "officer" | "agent" | "tripwire" | "default";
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
  return {
    ...(input.decision?.plateId ? { plateId: input.decision.plateId } : {}),
    ...(planningDepth ? { planningDepth } : {}),
    ...(planGate ? { planGate } : {}),
    ...(input.taskSize
      ? { taskBand: input.taskSize.band, taskSizeSource: input.taskSize.source }
      : {}),
  };
}
