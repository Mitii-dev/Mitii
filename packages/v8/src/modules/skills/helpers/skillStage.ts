import type { SkillUseStage } from "../constants";
import type { SkillIndexEntry } from "../contracts";

/** True when no stage is requested, or the skill applies at that stage. */
export function skillAppliesAtStage(
  skill: Pick<SkillIndexEntry, "stages">,
  stage: SkillUseStage | undefined,
): boolean {
  if (!stage) return true;
  const stages = skill.stages ?? [];
  return stages.length === 0 || stages.includes(stage);
}
