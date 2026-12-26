import type { SkillsCatalogPort } from "../../../modules/skills";
import type { PlanningSkillHint } from "../../../modules/planning";

export const PLANNING_VISIBLE_SKILL_ID = "planning-visible";
export const AGENT_INTERNAL_PLANNING_SKILL_ID = "agent-internal-planning";

/** Skill whose planning spec belongs on this draft. */
export function resolvePlanningSkillId(params: {
  mode?: string;
  route?: string;
  planningDepth?: string;
  taskSize?: string;
  scope?: string;
  complexity?: string;
  primaryIntent?: string;
}): string | undefined {
  if (params.planningDepth === "none") return undefined;
  const visible =
    params.mode === "plan" ||
    params.route === "plan" ||
    params.planningDepth === "visible";
  if (!visible && params.planningDepth === "internal") {
    return AGENT_INTERNAL_PLANNING_SKILL_ID;
  }
  if (!visible) return undefined;
  return PLANNING_VISIBLE_SKILL_ID;
}

export async function loadPlanningSkillHint(
  catalog: SkillsCatalogPort | undefined,
  skillId: string | undefined,
): Promise<PlanningSkillHint | undefined> {
  if (!catalog || !skillId) return undefined;
  try {
    const loaded = catalog.loadBody ? await catalog.loadBody(skillId) : undefined;
    const body = loaded?.content?.trim();
    if (body) {
      return { id: skillId, content: body, priority: 200 };
    }
    const listed = await catalog.list();
    const match = listed.find((skill) => skill.id === skillId);
    const listedBody =
      match && "content" in match && typeof match.content === "string"
        ? match.content.trim()
        : "";
    if (listedBody) {
      return { id: skillId, content: listedBody, priority: 200 };
    }
  } catch {
    // Catalog failures must not block planning.
  }
  return undefined;
}
