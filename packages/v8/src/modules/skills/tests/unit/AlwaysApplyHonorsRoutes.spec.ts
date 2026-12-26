import { describe, expect, it } from "vitest";

import {
  InMemorySkillsCatalog,
  SkillsPipeline,
  SKILLS_SCHEMA_VERSION,
} from "../..";

describe("alwaysApply honors declared routes", () => {
  it("does not always-apply a plan-route skill on execute", async () => {
    const pipeline = new SkillsPipeline({
      catalog: new InMemorySkillsCatalog([
        {
          id: "planning-default",
          title: "Default Planning",
          content: "Plan with Discover, Change, and Verify.",
          intents: ["feature"],
          routes: ["plan"],
          tags: ["plan"],
          paths: [],
          priority: 180,
          alwaysApply: true,
        },
        {
          id: "agent-internal-planning",
          title: "Agent Internal Planning",
          content: "Seal a short internal plan.",
          intents: ["feature"],
          routes: ["execute"],
          tags: ["plan"],
          paths: [],
          priority: 210,
          alwaysApply: false,
        },
      ]),
    });

    const result = await pipeline.select({
      schemaVersion: SKILLS_SCHEMA_VERSION,
      query: "Add notes create",
      mode: "agent",
      route: "execute",
      evidence: {
        primaryIntent: "feature",
        secondaryIntents: [],
      },
      preferredSkillIds: ["agent-internal-planning"],
    });

    expect(result.instructions.map((block) => block.id)).toContain(
      "agent-internal-planning",
    );
    expect(result.instructions.map((block) => block.id)).not.toContain(
      "planning-default",
    );
  });
});
