/**
 * Soft-prefer catalog skills from Officer taskSize / Plan band / route.
 * Advisory only — never hard-required; missing catalog ids are ignored upstream.
 */

import {
  resolvePlanBand,
  type PlanBand,
  type ResolvePlanBandInput,
} from "../plan/ResolvePlanBand";
import {
  AGENT_INTERNAL_PLANNING_SKILL_ID,
  PLANNING_VISIBLE_SKILL_ID,
} from "../plan/LoadPlanningSkill";

export { PLANNING_VISIBLE_SKILL_ID };
export const AGENT_FAST_TRACK_SKILL_ID = "agent-fast-track" as const;
export { AGENT_INTERNAL_PLANNING_SKILL_ID };

const PREFERRED_ROUTES = new Set(["plan", "execute"]);

/**
 * Prefer planning-visible for medium/large plan or visible execute.
 * Agent internal uses agent-internal-planning. Fast track uses agent-fast-track.
 */
export function resolvePreferredSkillIdsForRun(params: {
  taskSize?: string;
  route?: string;
  scope?: string;
  complexity?: string;
  primaryIntent?: string;
  planningDepth?: string;
  /** When set, skips re-deriving from taskSize. */
  band?: PlanBand;
}): string[] {
  const route = params.route?.trim();
  if (route && !PREFERRED_ROUTES.has(route)) {
    return [];
  }
  if (route === "execute" && params.planningDepth === "none") {
    return [AGENT_FAST_TRACK_SKILL_ID];
  }
  if (route === "execute" && params.planningDepth === "internal") {
    return [AGENT_INTERNAL_PLANNING_SKILL_ID];
  }
  const band =
    params.band ??
    resolvePlanBand({
      taskSize: params.taskSize,
      scope: params.scope,
      complexity: params.complexity,
      primaryIntent: params.primaryIntent,
    } satisfies ResolvePlanBandInput);
  if (band === "medium" || band === "big" || band === "very_big") {
    return [PLANNING_VISIBLE_SKILL_ID];
  }
  return [];
}
