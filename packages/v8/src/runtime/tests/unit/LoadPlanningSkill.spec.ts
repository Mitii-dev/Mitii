import { describe, expect, it } from "vitest";

import { InMemorySkillsCatalog } from "../../../modules/skills";
import { renderSkillPlanningOutline } from "../../../modules/planning/adapters/llm/discoveredPlanPrompt";
import { buildPlanningInputFromRuntime } from "../../helpers/plan/BuildPlanningInputFromRuntime";
import {
  loadPlanningSkillHint,
  resolvePlanningSkillId,
} from "../../helpers/plan/LoadPlanningSkill";
import { baseInput } from "../../../modules/planning/tests/planningHarness";

const INTERNAL_BODY = [
  "# Planning",
  "",
  "Discovery already ran.",
  "",
  "## Artifact",
  "",
  "- Each Change step names write, mustRead, preserve, and done-when",
  "",
  "## Steps",
  "",
  "- Write only observed or ask-named paths",
  "- Verify with the declared command and expected result",
  "",
  "# Playbook",
  "",
  "Internal playbook essay that must not appear",
].join("\n");

const VISIBLE_BODY = [
  "# Planning",
  "",
  "Discovery already ran.",
  "",
  "## Artifact",
  "",
  "- Each Change step names path, current behavior, exact edit, preserve, write, mustRead, and done-when",
  "- Each Verify step names the declared command and expected result",
  "",
  "## Small",
  "",
  "- One coherent write set with fully specified steps",
  "",
  "## Medium",
  "",
  "- Findings first, then ordered file-scoped steps",
  "",
  "## Large",
  "",
  "- Named phases in dependency order",
  "",
  "# Playbook",
  "",
  "Visible playbook essay that must not appear",
].join("\n");

describe("planning skill selection", () => {
  it("picks agent-internal-planning for internal execute drafts", () => {
    expect(
      resolvePlanningSkillId({
        mode: "agent",
        route: "execute",
        planningDepth: "internal",
      }),
    ).toBe("agent-internal-planning");
  });

  it("picks planning-visible for Plan mode at every size", () => {
    expect(
      resolvePlanningSkillId({
        mode: "plan",
        route: "plan",
        planningDepth: "visible",
        taskSize: "small",
      }),
    ).toBe("planning-visible");
    expect(
      resolvePlanningSkillId({
        mode: "plan",
        route: "plan",
        planningDepth: "visible",
        taskSize: "large",
      }),
    ).toBe("planning-visible");
  });

  it("skips a draft skill on fast track", () => {
    expect(
      resolvePlanningSkillId({
        mode: "agent",
        route: "execute",
        planningDepth: "none",
        taskSize: "small",
      }),
    ).toBeUndefined();
  });

  it("injects the visible spec depth and keeps playbook out", async () => {
    const catalog = new InMemorySkillsCatalog([
      {
        id: "planning-visible",
        title: "Visible Planning",
        content: VISIBLE_BODY,
        intents: ["feature"],
        routes: ["plan", "execute"],
        tags: ["plan"],
        paths: [],
        priority: 200,
        alwaysApply: true,
      },
    ]);
    const hint = await loadPlanningSkillHint(catalog, "planning-visible");
    expect(hint?.content).toContain("## Artifact");
    const outline = renderSkillPlanningOutline(
      baseInput({
        mode: "plan",
        route: "plan",
        planningDepth: "visible",
        evidence: {
          primaryIntent: "feature",
          secondaryIntents: [],
          interactionIntent: "plan",
          scope: "file",
          complexity: "simple",
          risk: "low",
          clarity: "clear",
          taskSize: "small",
          targets: [{ kind: "file", value: "src/auth.ts", explicit: true }],
          constraints: [],
          requestedOutcomes: [],
          recommendsPlanning: true,
          recommendsVerification: true,
          changeImpact: ["code"],
        },
        skills: hint ? [hint] : [],
      }) as never,
    );
    expect(outline).toContain("skill_planning_outline");
    expect(outline).toContain("## Artifact");
    expect(outline).toContain("write, mustRead");
    expect(outline).toContain("preserve");
    expect(outline).toContain("done-when");
    expect(outline).toContain("declared command");
    expect(outline).toContain("One coherent write set with fully specified steps");
    expect(outline).not.toContain("Findings first, then ordered file-scoped steps");
    expect(outline).not.toContain("Named phases in dependency order");
    expect(outline).not.toContain("Visible playbook essay");
  });

  it("injects the compact internal spec", async () => {
    const catalog = new InMemorySkillsCatalog([
      {
        id: "agent-internal-planning",
        title: "Agent Internal Planning",
        content: INTERNAL_BODY,
        intents: ["feature"],
        routes: ["execute"],
        tags: ["plan"],
        paths: [],
        priority: 210,
        alwaysApply: false,
      },
    ]);
    const hint = await loadPlanningSkillHint(
      catalog,
      "agent-internal-planning",
    );
    expect(hint?.content).toContain("write, mustRead, preserve, and done-when");
    const input = buildPlanningInputFromRuntime({
      assessment: {
        primaryTaskIntent: "feature",
        secondaryTaskIntents: [],
        interactionIntent: "act",
        scope: "package",
        difficulty: "moderate",
        risk: "medium",
        clarityConfidence: "high",
        taskBand: "medium",
        planningHint: "none",
      } as never,
      decision: { route: "execute", planningDepth: "internal" } as never,
      mode: "agent",
      skills: hint ? [hint] : [],
    });
    const outline = renderSkillPlanningOutline(
      baseInput({
        mode: "agent",
        route: "execute",
        planningDepth: "internal",
        skills: input.skills,
      }) as never,
    );
    expect(outline).toContain("skill_planning_outline");
    expect(outline).toContain("write, mustRead, preserve, and done-when");
    expect(outline).toContain("declared command and expected result");
    expect(outline).not.toContain("Internal playbook essay");
  });

  it("id-only pins still produce no outline", () => {
    const input = buildPlanningInputFromRuntime({
      pack: {
        pins: { skillIds: ["agent-internal-planning"] },
        scope: { focusPaths: [] },
      } as never,
      assessment: {
        primaryTaskIntent: "feature",
        secondaryTaskIntents: [],
        interactionIntent: "act",
        scope: "package",
        difficulty: "moderate",
        risk: "medium",
        clarityConfidence: "high",
        taskBand: "medium",
        planningHint: "none",
      } as never,
      decision: { route: "execute", planningDepth: "internal" } as never,
      mode: "agent",
    });
    expect(input.skills?.[0]?.content).toBe("agent-internal-planning");
    const outline = renderSkillPlanningOutline(
      baseInput({
        mode: "agent",
        route: "execute",
        planningDepth: "internal",
        skills: input.skills,
      }) as never,
    );
    expect(outline).toBeUndefined();
  });
});
