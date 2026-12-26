import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../planning";
import { DEFAULT_MAX_TASKS, TaskListPipeline } from "../../index";

function planWithSteps(stepCount: number): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Fix TS2322 across the package",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "low",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Fix the class in batches",
        steps: Array.from({ length: stepCount }, (_, index) => ({
          id: `step-fix-diagnostic-${index + 1}`,
          intent: `Fix TS2322 in file${index + 1}.ts`,
          targetRefs: [`src/file${index + 1}.ts`],
          actionSummary: `Address the reported TS2322 diagnostic in src/file${index + 1}.ts.`,
          expectedOutcome: "TS2322 is gone",
          riskLevel: "low" as const,
        })),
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
}

describe("refillTaskListFromPlan", () => {
  const pipeline = new TaskListPipeline();

  it("streams the next unused plan step after a live item completes", () => {
    const plan = planWithSteps(10);
    const derived = pipeline.deriveFromPlan(plan);
    expect(derived.taskList?.items).toHaveLength(DEFAULT_MAX_TASKS);
    const live = {
      ...derived.taskList!,
      items: derived.taskList!.items.map((item, index) =>
        index === 0 ? { ...item, status: "done" as const } : item,
      ),
    };

    const refilled = pipeline.refillFromPlan(live, plan);
    expect(refilled.reasonCodes).toContain("task_list_refilled");
    expect(refilled.taskList?.items).toHaveLength(DEFAULT_MAX_TASKS);
    expect(
      refilled.taskList?.items.some((item) => item.id === "step-fix-diagnostic-1"),
    ).toBe(false);
    expect(
      refilled.taskList?.items.map((item) => item.sourceRef),
    ).toContain("step-fix-diagnostic-9");
    expect(
      refilled.taskList?.items.filter((item) => item.status === "active"),
    ).toHaveLength(1);
  });

  it("does not add overflow while the live list is full of unfinished work", () => {
    const plan = planWithSteps(10);
    const derived = pipeline.deriveFromPlan(plan);
    const refilled = pipeline.refillFromPlan(derived.taskList!, plan);
    expect(refilled.reasonCodes).toContain("task_list_unchanged");
    expect(refilled.taskList?.items.map((item) => item.id)).toEqual(
      derived.taskList?.items.map((item) => item.id),
    );
  });

  it("skips notebook-completed step ids when streaming overflow", () => {
    const plan = planWithSteps(10);
    const derived = pipeline.deriveFromPlan(plan);
    const live = {
      ...derived.taskList!,
      items: derived.taskList!.items.map((item, index) =>
        index === 0 ? { ...item, status: "done" as const } : item,
      ),
    };

    const refilled = pipeline.refillFromPlan(live, plan, undefined, [
      "step-fix-diagnostic-1",
      "step-fix-diagnostic-9",
    ]);
    expect(refilled.reasonCodes).toContain("task_list_refilled");
    expect(
      refilled.taskList?.items.map((item) => item.sourceRef),
    ).not.toContain("step-fix-diagnostic-9");
    expect(
      refilled.taskList?.items.map((item) => item.sourceRef),
    ).toContain("step-fix-diagnostic-10");
  });

  it("refills a plan desk after detailing rewrites step ids", () => {
    const outlined = planWithSteps(1);
    outlined.phases = [
      {
        id: "phase-1",
        name: "Profile Config",
        purpose: "Phase 1",
        steps: [
          {
            id: "phase-1-draft-1",
            intent: "Outline — Phase 1 — Profile Config",
            targetRefs: ["test/shared/config/runProfiles.ts"],
            actionSummary: "Apply outline work in runProfiles.ts",
            expectedOutcome: "Phase files updated",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      {
        id: "phase-2",
        name: "Profile CLI",
        purpose: "Phase 2",
        steps: [
          {
            id: "phase-2-draft-1",
            intent: "Outline — Phase 2 — Profile CLI",
            targetRefs: ["package.json"],
            actionSummary: "Apply outline work in package.json",
            expectedOutcome: "Phase files updated",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ];
    const derived = pipeline.deriveFromPlan(outlined);
    const detailed: PlanArtifact = {
      ...outlined,
      phases: outlined.phases.map((phase) =>
        phase.id === "phase-1"
          ? {
              ...phase,
              steps: [
                {
                  id: "phase-1_detail_1",
                  intent: "Create the run profile registry",
                  targetRefs: ["test/shared/config/runProfiles.ts"],
                  actionSummary: "Add runProfiles.ts",
                  expectedOutcome: "Profiles are registered",
                  riskLevel: "low" as const,
                },
              ],
            }
          : phase,
      ),
    };
    const drained = {
      ...derived.taskList!,
      items: derived.taskList!.items.map((item) => ({
        ...item,
        status: "done" as const,
      })),
    };

    const refilled = pipeline.refillFromPlan(drained, detailed, undefined, [
      "phase-1-draft-1",
    ]);
    expect(refilled.reasonCodes).toContain("task_list_refilled");
    expect(refilled.taskList?.items.map((item) => item.sourceRef)).toContain(
      "phase-1_detail_1",
    );
  });
});

