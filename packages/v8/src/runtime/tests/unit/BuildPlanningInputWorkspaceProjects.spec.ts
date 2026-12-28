import { describe, expect, it } from "vitest";

import { planningInputSchema } from "../../../modules/planning";
import type { SituationPack } from "../../contracts/orient/SituationPack";
import {
  buildPlanningInputFromRuntime,
  workspaceProjectsFromPack,
} from "../../helpers/plan/BuildPlanningInputFromRuntime";

function pack(projects: NonNullable<SituationPack["projects"]>, focusPaths: string[] = []) {
  return {
    schemaVersion: 1,
    request: { text: "Show the cart" },
    projects,
    scope: { focusPaths },
    omissions: {},
    reasonCodes: [],
  } as unknown as SituationPack;
}

describe("buildPlanningInputFromRuntime: workspace projects", () => {
  it("passes catalog scripts and test folders to planning", () => {
    const input = buildPlanningInputFromRuntime({
      pack: pack([
        {
          id: ".",
          name: "shop",
          language: "typescript",
          packageManager: "npm",
          scripts: { build: "vite build", test: "vitest run" },
          testRoots: ["tests"],
        },
      ]),
      assessment: {
        primaryTaskIntent: "feature",
        interactionIntent: "act",
        scope: "module",
        difficulty: "moderate",
        risk: "medium",
        taskBand: "medium",
        clarityConfidence: 0.9,
        planningHint: "visible",
      } as never,
      decision: { route: "plan", planningDepth: "visible" } as never,
      mode: "agent",
    });
    expect(input.workspaceProjects).toEqual([
      {
        id: ".",
        packageManager: "npm",
        scripts: { build: "vite build", test: "vitest run" },
        testRoots: ["tests"],
      },
    ]);
    expect(() => planningInputSchema.parse(input)).not.toThrow();
  });

  it("keeps the root and focus owners first and fits the limits", () => {
    const many = Array.from({ length: 12 }, (_, index) => ({
      id: `packages/p${index}`,
      scripts: Object.fromEntries(
        Array.from({ length: 30 }, (_, s) => [`s${s}`, "x".repeat(400)]),
      ),
    }));
    const projects = workspaceProjectsFromPack(
      pack([...many, { id: "." }], ["packages/p11/src/a.ts"]),
      ["packages/p11/src/a.ts"],
    );
    expect(projects).toHaveLength(8);
    expect(projects[0]!.id).toBe(".");
    expect(projects[1]!.id).toBe("packages/p11");
    expect(Object.keys(projects[1]!.scripts!)).toHaveLength(24);
    expect(projects[1]!.scripts!.s0).toHaveLength(300);
  });

  it("omits the field without catalog projects", () => {
    expect(workspaceProjectsFromPack(undefined, [])).toEqual([]);
  });
});
