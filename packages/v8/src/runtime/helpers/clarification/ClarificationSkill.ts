import type { SkillsCatalogPort } from "../../../modules/skills";

export const CLARIFICATION_SKILL_ID = "clarification";

/** Bundled fallback when the host catalog is missing or the skill is absent. */
export const CLARIFICATION_SKILL_FALLBACK = [
  "Decide from the ask and the files already observed.",
  "Prefer a stated assumption over a pause when a safe default exists.",
  "Ask only for a real product fork: interaction, target, scope, outcome, diagnose vs fix.",
  "Never ask the user to inspect paths discovery can read, repair a plan, or answer D17 leftovers.",
  "When a pause is justified, draft 1-2 context lines, one question, 2-4 mutually exclusive options, and exactly one recommended option with a one-line grounded reason.",
  "Do not emit an Other chip. Hosts own custom input and always render it last.",
  "Origins: early_decide, scope_fork, hollow_plan, evidence_gap.",
  "After a clarification answer, do not re-ask the same fork.",
].join("\n");

/**
 * Load the clarification playbook. Clarify routes skip enrich, so this
 * catalog lookup is the injection path for officer / plan-clarify prompts.
 */
export async function loadClarificationSkillText(
  catalog?: SkillsCatalogPort,
): Promise<string> {
  if (!catalog) return CLARIFICATION_SKILL_FALLBACK;
  try {
    const loaded = catalog.loadBody
      ? await catalog.loadBody(CLARIFICATION_SKILL_ID)
      : undefined;
    const body = loaded?.content?.trim();
    if (body) return body;
    const listed = await catalog.list();
    const match = listed.find((skill) => skill.id === CLARIFICATION_SKILL_ID);
    const listedBody =
      match && "content" in match && typeof match.content === "string"
        ? match.content.trim()
        : "";
    if (listedBody) return listedBody;
  } catch {
    // Catalog failures must not block understanding or planning.
  }
  return CLARIFICATION_SKILL_FALLBACK;
}

export function withClarificationSkill(
  system: string,
  skillText?: string,
): string {
  const playbook = skillText?.trim() || CLARIFICATION_SKILL_FALLBACK;
  return `${system}\n\nClarification playbook:\n${playbook}`;
}
