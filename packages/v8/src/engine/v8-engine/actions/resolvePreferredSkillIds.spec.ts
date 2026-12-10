import { describe, expect, it } from "vitest";

import {
  LARGE_PLANNING_SKILL_ID,
  MEDIUM_PLANNING_SKILL_ID,
  resolvePreferredSkillIdsForRun,
} from "./resolvePreferredSkillIds";

describe("resolvePreferredSkillIdsForRun", () => {
  it("soft-prefers medium-planning for medium plan/execute", () => {
    expect(
      resolvePreferredSkillIdsForRun({
        taskSize: "medium",
        route: "execute",
      }),
    ).toEqual([MEDIUM_PLANNING_SKILL_ID]);
    expect(
      resolvePreferredSkillIdsForRun({
        taskSize: "medium",
        route: "plan",
      }),
    ).toEqual([MEDIUM_PLANNING_SKILL_ID]);
  });

  it("soft-prefers L planning skill for large / very_big bands", () => {
    expect(
      resolvePreferredSkillIdsForRun({
        taskSize: "large",
        route: "execute",
      }),
    ).toEqual([LARGE_PLANNING_SKILL_ID]);
    expect(
      resolvePreferredSkillIdsForRun({
        taskSize: "large",
        scope: "multi_package",
        primaryIntent: "architecture",
        route: "plan",
      }),
    ).toEqual([LARGE_PLANNING_SKILL_ID]);
  });

  it("does not prefer planning skills for small or diagnose", () => {
    expect(
      resolvePreferredSkillIdsForRun({
        taskSize: "small",
        route: "execute",
      }),
    ).toEqual([]);
    expect(
      resolvePreferredSkillIdsForRun({
        taskSize: "medium",
        route: "diagnose",
      }),
    ).toEqual([]);
  });
});
