import { describe, expect, it } from "vitest";

import {
  InMemorySkillsCatalog,
  SkillsPipeline,
  SKILLS_SCHEMA_VERSION,
  SKILL_USE_STAGES,
  skillIndexEntrySchema,
} from "../..";
import type { SkillDescriptor } from "../..";

const catalog: SkillDescriptor[] = [
  {
    id: "draft-planner",
    title: "Draft planner",
    content: "Write the plan artifact with phases and verify commands.",
    intents: ["feature"],
    routes: ["plan", "execute"],
    tags: ["plan"],
    paths: [],
    priority: 200,
    alwaysApply: true,
    conflictGroup: "planning",
    stages: ["plan_draft"],
  },
  {
    id: "plan-executor",
    title: "Plan executor",
    content: "Work the attached phase steps in order and record the outcome.",
    intents: [],
    routes: ["execute"],
    tags: ["plan-execution"],
    paths: [],
    priority: 220,
    alwaysApply: false,
    requireTagEvidence: true,
    stages: ["tool_loop"],
  },
  {
    id: "safety-always",
    title: "Safety",
    content: "Never invent permissions beyond the granted tools.",
    intents: [],
    routes: [],
    tags: [],
    paths: [],
    priority: 200,
    alwaysApply: true,
  },
];

function select(overrides: Partial<Parameters<SkillsPipeline["select"]>[0]> = {}) {
  return new SkillsPipeline({ catalog: new InMemorySkillsCatalog(catalog) }).select({
    schemaVersion: SKILLS_SCHEMA_VERSION,
    query: "Add config-driven run profiles",
    mode: "agent",
    route: "execute",
    evidence: { primaryIntent: "feature", secondaryIntents: [] },
    ...overrides,
  });
}

describe("skill stages", () => {
  it("exposes plan_draft and tool_loop", () => {
    expect(SKILL_USE_STAGES).toEqual(["plan_draft", "tool_loop"]);
  });

  it("accepts known stages and rejects unknown ones", () => {
    const base = { id: "x", title: "X" };
    expect(skillIndexEntrySchema.parse({ ...base, stages: ["tool_loop"] }).stages).toEqual(["tool_loop"]);
    expect(skillIndexEntrySchema.parse(base).stages).toBeUndefined();
    expect(skillIndexEntrySchema.safeParse({ ...base, stages: ["execute"] }).success).toBe(false);
  });

  it("leaves a plan_draft skill out of the tool loop, even as alwaysApply", async () => {
    const result = await select({ stage: "tool_loop" });
    const ids = result.instructions.map((skill) => skill.id);
    expect(ids).not.toContain("draft-planner");
    expect(ids).toContain("safety-always");
  });

  it("omits a required skill whose stages exclude the requested stage", async () => {
    const result = await select({
      stage: "tool_loop",
      requiredSkillIds: ["draft-planner", "plan-executor"],
    });
    const ids = result.instructions.map((skill) => skill.id);
    expect(ids).toContain("plan-executor");
    expect(ids).not.toContain("draft-planner");
    expect(result.omissions).toContainEqual({ skillId: "draft-planner", reason: "stage_mismatch" });
  });

  it("skips a preferred skill at the wrong stage", async () => {
    const result = await select({ stage: "tool_loop", preferredSkillIds: ["draft-planner"] });
    expect(result.instructions.map((skill) => skill.id)).not.toContain("draft-planner");
  });

  it("keeps the plan_draft skill when the plan_draft stage is requested", async () => {
    const result = await select({ stage: "plan_draft", route: "plan", mode: "plan" });
    expect(result.instructions.map((skill) => skill.id)).toContain("draft-planner");
  });

  it("does not filter by stage when no stage is requested", async () => {
    const result = await select({ requiredSkillIds: ["draft-planner"] });
    expect(result.instructions.map((skill) => skill.id)).toContain("draft-planner");
  });
});
