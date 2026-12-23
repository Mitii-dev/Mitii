import {
  executeFastPathPlate,
  executeMutatePlate,
  planVisiblePlate,
  type DecisionPlate,
} from "../../../modules/decision-policy";

export type ForcedPlanningDepth = "none" | "internal" | "visible";

/**
 * Lab / bench override. Applied after the plate is chosen so A/B runs can
 * force the same ask onto fast, internal, or visible planning.
 */
export function applyForcedPlanningDepth(input: {
  mode: "ask" | "plan" | "agent";
  plate: DecisionPlate;
  force?: ForcedPlanningDepth;
}): { plate: DecisionPlate; reasonCodes: string[] } {
  if (!input.force || input.mode !== "agent") {
    return { plate: input.plate, reasonCodes: [] };
  }
  if (input.plate.route !== "execute" && input.plate.route !== "plan") {
    return { plate: input.plate, reasonCodes: [] };
  }

  if (input.force === "none") {
    return {
      plate: executeFastPathPlate,
      reasonCodes: ["planning_depth_forced_none"],
    };
  }
  if (input.force === "internal") {
    return {
      plate: executeMutatePlate,
      reasonCodes: ["planning_depth_forced_internal"],
    };
  }
  return {
    plate: planVisiblePlate,
    reasonCodes: ["planning_depth_forced_visible"],
  };
}
