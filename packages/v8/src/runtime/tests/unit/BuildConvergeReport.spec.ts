import { describe, expect, it } from "vitest";

import type { PlanArtifact } from "../../../modules/planning";
import { buildConvergeReport } from "../../helpers/plan/BuildConvergeReport";

function samplePlan(overrides?: Partial<PlanArtifact>): PlanArtifact {
  return {
    schemaVersion: 1,
    objective: "Fix login null crash",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "medium",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: [],
    },
    phases: [
      {
        id: "p1",
        name: "Change",
        purpose: "Patch login",
        steps: [
          {
            id: "s1",
            intent: "Patch Login.ts null guard",
            targetRefs: ["src/auth/Login.ts"],
            actionSummary: "Add null check",
            expectedOutcome: "No crash",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: ["login safe"],
      },
      {
        id: "p2",
        name: "Verify",
        purpose: "Prove",
        steps: [
          {
            id: "s2",
            intent: "Run unit tests",
            targetRefs: ["src/auth/Login.test.ts"],
            actionSummary: "pnpm test",
            expectedOutcome: "Green",
            riskLevel: "low",
          },
        ],
        dependencies: ["p1"],
        successCriteria: ["tests pass"],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: ["tests"], manualQa: [], commands: ["pnpm test"] },
    approvalRequired: true,
    processHintsApplied: [],
    ...overrides,
  };
}

describe("buildConvergeReport (W10 / D22)", () => {
  it("skips without a plan", () => {
    const report = buildConvergeReport({ enabled: true });
    expect(report.status).toBe("skipped");
    expect(report.reasonCodes).toContain("converge_report_skipped_no_plan");
  });

  it("reports converged when all steps done and targets touched", () => {
    const report = buildConvergeReport({
      enabled: true,
      plan: samplePlan(),
      completedPlanStepIds: ["s1", "s2"],
      changedFiles: ["src/auth/Login.ts", "src/auth/Login.test.ts"],
      verify: { ranVerify: true, invalidated: false, finished: true, runnerStatus: "passed" },
      deskOpen: false,
      campaignActive: false,
    });
    expect(report.status).toBe("converged");
    expect(report.reasonCodes).toContain("converge_status_converged");
    expect(report.gaps).toEqual([]);
    expect(report.summaryMarkdown).toContain("converged");
  });

  it("flags incomplete steps and untouched targets as gaps", () => {
    const report = buildConvergeReport({
      enabled: true,
      plan: samplePlan(),
      completedPlanStepIds: ["s1"],
      changedFiles: ["src/auth/Login.ts"],
      deskOpen: false,
      campaignActive: false,
    });
    expect(report.status).toBe("gaps");
    expect(report.gaps.some((g) => g.kind === "incomplete_step")).toBe(true);
    expect(report.untouchedPlanTargets).toContain("src/auth/Login.test.ts");
    expect(report.suggestedPatches.gapTasks.length).toBeGreaterThan(0);
    expect(report.reasonCodes).toContain("converge_status_gaps");
  });

  it("flags scope creep paths outside the plan fence", () => {
    const report = buildConvergeReport({
      enabled: true,
      plan: samplePlan(),
      completedPlanStepIds: ["s1", "s2"],
      changedFiles: [
        "src/auth/Login.ts",
        "src/auth/Login.test.ts",
        "src/unrelated/Extra.ts",
      ],
      deskOpen: false,
      campaignActive: false,
    });
    expect(report.status).toBe("gaps");
    expect(report.scopeCreepPaths).toContain("src/unrelated/Extra.ts");
    expect(report.reasonCodes).toContain("converge_scope_creep_paths");
    expect(
      report.suggestedPatches.openQuestions.some((q) =>
        q.includes("src/unrelated/Extra.ts"),
      ),
    ).toBe(true);
  });

  it("skips when desk still open", () => {
    const report = buildConvergeReport({
      enabled: true,
      plan: samplePlan(),
      deskOpen: true,
    });
    expect(report.status).toBe("skipped");
    expect(report.reasonCodes).toContain("converge_report_skipped_open_desk");
  });
});
