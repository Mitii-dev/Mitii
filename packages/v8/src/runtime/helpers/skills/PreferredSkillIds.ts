/**
 * Soft-prefer catalog skills from Officer taskSize / Plan band / route.
 * Advisory only — never hard-required; missing catalog ids are ignored upstream.
 */

import {
  resolvePlanBand,
  type PlanBand,
  type ResolvePlanBandInput,
} from "../plan/ResolvePlanBand";

export const MEDIUM_PLANNING_SKILL_ID = "medium-planning" as const;
export const LARGE_PLANNING_SKILL_ID = "planning-and-task-breakdown" as const;

const PREFERRED_ROUTES = new Set(["plan", "execute"]);

/**
 * Prefer band skills for plan/execute.
 * normal → none; medium → medium-planning; big/very_big → L planning skill.
 */
export function resolvePreferredSkillIdsForRun(params: {
  taskSize?: string;
  route?: string;
  scope?: string;
  complexity?: string;
  primaryIntent?: string;
  /** When set, skips re-deriving from taskSize. */
  band?: PlanBand;
}): string[] {
  const route = params.route?.trim();
  if (route && !PREFERRED_ROUTES.has(route)) {
    return [];
  }
  const band =
    params.band ??
    resolvePlanBand({
      taskSize: params.taskSize,
      scope: params.scope,
      complexity: params.complexity,
      primaryIntent: params.primaryIntent,
    } satisfies ResolvePlanBandInput);
  if (band === "medium") return [MEDIUM_PLANNING_SKILL_ID];
  if (band === "big" || band === "very_big") return [LARGE_PLANNING_SKILL_ID];
  return [];
}
