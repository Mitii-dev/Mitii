import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../planning";
import {
  TaskListPipeline,
  buildTaskBrief,
  seedAgentBrief,
  seedAgentTasks,
} from "../../index";

describe("task brief", () => {
  it("copies full plan step body onto derived rows", () => {
    const plan: PlanArtifact = {
      schemaVersion: PLANNING_SCHEMA_VERSION,
      objective: "Update widget behavior",
      assumptions: [],
      openQuestions: [],
      contextReviewed: [],
      constraints: [],
      dimensions: {
        scope: "package",
        risk: "medium",
        clarity: "clear",
        complexity: "moderate",
        changeImpact: ["code"],
      },
      phases: [
        {
          id: "phase-change",
          name: "Change",
          purpose: "Modify",
          steps: [
            {
              id: "change-widget",
              intent: "Update widget behavior",
              targetRefs: ["src/widget.ts"],
              actionSummary:
                "Change the widget implementation so the loading label stays visible while submit is pending.",
              expectedOutcome: "Widget matches requested behavior",
              verification: "Run the focused widget test",
              likelyModify: ["src/widget.css"],
              riskLevel: "medium",
            },
          ],
          dependencies: [],
          successCriteria: [],
        },
      ],
      risks: [],
      alternatives: [],
      verification: { checks: [], manualQa: [], commands: [] },
      approvalRequired: false,
      processHintsApplied: [],
    };

    const result = new TaskListPipeline().deriveFromPlan(plan);
    const item = result.taskList?.items[0];
    expect(item?.actionSummary).toContain("loading label stays visible");
    expect(item?.doneWhen).toBe("Widget matches requested behavior");
    expect(item?.verify).toBe("Run the focused widget test");
    expect(item?.phaseId).toBe("phase-change");
    expect(item?.likelyModify).toEqual(["src/widget.css"]);
    expect(item?.detail).toContain("Change the widget implementation");
    const brief = buildTaskBrief(result.taskList);
    expect(brief?.actionSummary).toContain("loading label stays visible");
    expect(brief?.likelyModify).toEqual(["src/widget.css"]);
  });

  it("seeds a short brief for a small agent ask", () => {
    const list = seedAgentTasks(
      "Add a new test case in frontend unique for the current case tree.",
    );
    expect(list?.items).toHaveLength(1);
    expect(list?.items[0]?.actionSummary).toContain("frontend unique");
    const withPaths = seedAgentTasks(
      "Patch src/auth/Login.ts and read src/auth/session.ts.",
      ["docs/CASE_LAYOUT.md", "src/auth/Login.ts"],
    );
    expect(withPaths?.items[0]?.affected).toEqual([
      "src/auth/Login.ts",
      "src/auth/session.ts",
    ]);
    expect(withPaths?.items[0]?.write).toBeUndefined();
    expect(withPaths?.items[0]?.mustRead).toBeUndefined();
    expect(withPaths?.items[0]?.likelyModify).toBeUndefined();
    expect(JSON.stringify(withPaths)).not.toContain("CASE_LAYOUT.md");
    expect(list?.source).toBe("agent");
    expect(seedAgentBrief("Add a new test case")?.items[0]?.status).toBe(
      "active",
    );
    expect(
      new TaskListPipeline().seedAgentBrief("Add a new test case")?.source,
    ).toBe("agent");
  });

  it("never turns a scoped package name into a path or a required write", () => {
    const list = seedAgentTasks(
      "Run pnpm --filter @mitii-bench/checks test and summarize failures.",
    );
    const item = list?.items[0];
    expect(item?.affected).toBeUndefined();
    expect(item?.write).toBeUndefined();
    expect(item?.mustRead).toBeUndefined();
  });

  it("declares no required writes even when the ask names paths and verbs", () => {
    const item = seedAgentTasks(
      "Fix the bug in ./src/a.ts then update packages/x/b.ts",
    )?.items[0];
    expect(item?.affected).toEqual(["./src/a.ts", "packages/x/b.ts"]);
    expect(item?.write).toBeUndefined();
  });
});
