import { describe, expect, it } from "vitest";

import {
  PLAN_STEP_PATH_LIMITS,
  PLANNING_SCHEMA_VERSION,
  type PlanArtifact,
} from "../../../planning";
import {
  buildTaskBrief as buildTaskBriefFromList,
  DEFAULT_MAX_TASK_WRITE_PATHS,
  DEFAULT_MAX_TASKS,
  TaskListPipeline,
} from "../../index";

function planWithSteps(stepCount: number): PlanArtifact {
  const phases = [];
  let remaining = stepCount;
  let phaseIndex = 0;
  while (remaining > 0) {
    const take = Math.min(remaining, 6);
    phases.push({
      id: `phase-${phaseIndex + 1}`,
      name: `Phase ${phaseIndex + 1}`,
      purpose: "Work",
      steps: Array.from({ length: take }, (_, index) => ({
        id: `step-${phaseIndex}-${index}`,
        intent: `Do step ${phaseIndex}-${index}`,
        targetRefs: [`src/feature/step-${phaseIndex}-${index}.ts`],
        actionSummary: `Action ${phaseIndex}-${index}`,
        expectedOutcome: "Done",
        riskLevel: "low" as const,
      })),
      dependencies: [],
      successCriteria: [],
    });
    remaining -= take;
    phaseIndex += 1;
  }
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Ship the feature safely",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "medium",
      clarity: "clear",
      complexity: "complex",
      changeImpact: ["code"],
    },
    phases,
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

describe("deriveTaskListFromPlan", () => {
  const pipeline = new TaskListPipeline();

  it("scopes the live desk to the first heavy phase (not the whole plan)", () => {
    // planWithSteps packs 6 steps per phase — derive must not flatten all 24.
    const result = pipeline.deriveFromPlan(planWithSteps(24), 12);
    expect(result.taskList?.items).toHaveLength(6);
    expect(
      result.taskList?.items.every((item) =>
        String(item.sourceRef ?? "").startsWith("step-0-"),
      ),
    ).toBe(true);
  });

  it("activates the first derived task and leaves the rest pending", () => {
    const result = pipeline.deriveFromPlan(planWithSteps(24));
    expect(result.status).toBe("applied");
    expect(result.taskList?.items.length).toBeGreaterThan(0);
    expect(result.taskList?.items.length).toBeLessThanOrEqual(DEFAULT_MAX_TASKS);
    expect(result.taskList?.items[0]?.status).toBe("active");
    expect(
      result.taskList?.items.slice(1).every((item) => item.status === "pending"),
    ).toBe(true);
    expect(result.taskList?.source).toBe("plan");
    expect(result.taskList?.purpose).toBe("execution");
    expect(result.reasonCodes).toContain("task_list_derived");
  });

  it("does not mark derived tasks done", () => {
    const result = pipeline.deriveFromPlan(planWithSteps(2));
    expect(result.taskList?.items.map((item) => item.status)).toEqual([
      "active",
      "pending",
    ]);
  });

  it("skips skill playbook bullets that are not executable work", () => {
    const plan = planWithSteps(1);
    plan.phases[0] = {
      ...plan.phases[0]!,
      name: "Verify",
      steps: [
        {
          id: "meta-1",
          intent: "You have a spec and need to break it into implementable units",
          targetRefs: [],
          actionSummary: "When to use this skill",
          expectedOutcome: "N/A",
          riskLevel: "low",
        },
        {
          id: "meta-2",
          intent: "Restate the goal and constraints from the spec",
          targetRefs: [],
          actionSummary: "Task-breakdown methodology",
          expectedOutcome: "N/A",
          riskLevel: "low",
        },
        {
          id: "meta-3",
          intent: "Produce ordered tasks with acceptance criteria",
          targetRefs: [],
          actionSummary: "Task-breakdown methodology",
          expectedOutcome: "N/A",
          riskLevel: "low",
        },
        {
          id: "real-1",
          intent: "Run typecheck on the package",
          targetRefs: ["packages/mui-builder/src/index.ts"],
          actionSummary: "pnpm --filter mui-builder typecheck",
          expectedOutcome: "No TS errors",
          riskLevel: "low",
        },
      ],
    };
    const result = pipeline.deriveFromPlan(plan);
    expect(result.taskList?.items.map((item) => item.title)).toEqual([
      "Run typecheck on the package index.ts",
    ]);
    expect(result.taskList?.items[0]?.status).toBe("active");
  });

  it("leaves the list empty for package-wide mega-objectives without a file", () => {
    const plan = planWithSteps(1);
    plan.objective = "Resolve all TypeScript compilation/type errors in the target package";
    plan.phases = [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Fix",
        steps: [
          {
            id: "step-implement",
            intent: "Resolve all TypeScript compilation/type errors in the target package",
            targetRefs: ["packages/mui-builder"],
            actionSummary: "Fix package errors",
            expectedOutcome: "Typecheck green",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Check",
        steps: [
          {
            id: "step-verify",
            intent: "Verify the fix in packages/mui-builder",
            targetRefs: ["packages/mui-builder"],
            actionSummary: "Run typecheck",
            expectedOutcome: "Green",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ];
    const result = pipeline.deriveFromPlan(plan);
    expect(result.status).toBe("rejected");
    expect(result.taskList).toBeUndefined();
    expect(result.reasonCodes).toContain("task_list_empty");
  });

  it("keeps only preferred work phases when Change/Verify exist (no deferred Discover append)", () => {
    const plan = planWithSteps(1);
    plan.phases = [
      {
        id: "phase-discover",
        name: "Discover",
        purpose: "Inspect",
        steps: [
          {
            id: "discover-behavior",
            intent: "Inspect current behavior",
            targetRefs: ["src/widget.ts"],
            actionSummary: "Read the current behavior",
            expectedOutcome: "Behavior understood",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      {
        id: "phase-change",
        name: "Change",
        purpose: "Modify",
        steps: [
          {
            id: "change-widget",
            intent: "Update widget behavior",
            targetRefs: ["src/widget.ts"],
            actionSummary: "Change the widget implementation",
            expectedOutcome: "Widget matches requested behavior",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Check",
        steps: [
          {
            id: "verify-widget",
            intent: "Verify widget behavior",
            targetRefs: ["src/widget.test.ts"],
            actionSummary: "Run the focused test",
            expectedOutcome: "Widget behavior is covered",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ];

    const result = pipeline.deriveFromPlan(plan);
    // Active phase = Change only; Verify arrives via refill after Change completes.
    expect(result.taskList?.items.map((item) => item.title)).toEqual([
      "Update widget behavior widget.ts",
    ]);
    expect(result.taskList?.items.map((item) => item.status)).toEqual(["active"]);
    expect(result.taskList?.items[0]?.detail).toContain("Scope: src/widget.ts");
    expect(result.taskList?.items[0]?.sourceRef).toBe("change-widget");
    expect(result.taskList?.items[0]?.write).toEqual(["src/widget.ts"]);

    const refilled = pipeline.refillFromPlan(
      {
        ...result.taskList!,
        items: result.taskList!.items.map((item) => ({
          ...item,
          status: "done" as const,
        })),
      },
      plan,
      undefined,
      ["change-widget"],
    );
    expect(refilled.taskList?.items.map((item) => item.sourceRef)).toContain(
      "verify-widget",
    );
    expect(
      refilled.taskList?.items.find((item) => item.sourceRef === "verify-widget")
        ?.settleOn,
    ).toBe("verify");
    const verifyRow = refilled.taskList?.items.find(
      (item) => item.sourceRef === "verify-widget",
    );
    // No declared command: the step's prose is the done-when, never `verify`.
    expect(verifyRow?.verify).toBeUndefined();
    expect(verifyRow?.doneWhen).toBe("Widget behavior is covered");
  });

  it("derives a raw verify command and expected result from the plan step", () => {
    const plan = planWithSteps(1);
    plan.phases = [
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Check",
        steps: [
          {
            id: "verify-widget",
            intent: "Verify widget behavior",
            targetRefs: ["src/widget.test.ts"],
            actionSummary: "Run the focused test",
            expectedOutcome: "Widget behavior is covered",
            verification: "pnpm test",
            expectedExit: 1,
            expectOutput: "widget pending",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ];

    const result = new TaskListPipeline().deriveFromPlan(plan);
    const row = result.taskList?.items.find(
      (item) => item.sourceRef === "verify-widget",
    );
    expect(row?.verify).toBe("pnpm test");
    expect(row?.expectedExit).toBe(1);
    expect(row?.expectOutput).toBe("widget pending");
  });

  it("starts a named multi-phase plan on phase 1 and keeps that phase's verification", () => {
    const plan = planWithSteps(1);
    plan.phases = [
      {
        id: "phase-1",
        name: "Canonicalize path resolution and add legacy filter",
        purpose: "Resolve paths",
        steps: [
          {
            id: "phase-1-paths",
            intent: "Canonicalize loader paths",
            targetRefs: ["packages/runner/src/paths.js", "packages/runner/src/loader.js"],
            actionSummary: "Resolve case paths through one helper",
            expectedOutcome: "Loader uses canonical paths",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: ["Loader paths resolve"],
      },
      {
        id: "phase-2",
        name: "Add catalog path metadata",
        purpose: "Catalog paths",
        steps: [
          {
            id: "phase-2-catalog",
            intent: "Add catalog path metadata",
            targetRefs: ["packages/catalog/src/index.js"],
            actionSummary: "Expose path metadata from the catalog",
            expectedOutcome: "Catalog returns path metadata",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-1"],
        successCriteria: [],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove each phase",
        steps: [
          {
            id: "phase-verify-draft-1",
            intent: "Phase 1 — Verify loader contract",
            targetRefs: ["packages/runner/test/loader.test.js"],
            actionSummary: "Run the loader contract test",
            expectedOutcome: "Loader contract passes",
            verification: "node --test packages/runner/test/loader.test.js",
            riskLevel: "low",
          },
          {
            id: "phase-verify-draft-2",
            intent: "Phase 2 — Verify catalog metadata",
            targetRefs: ["packages/catalog/test/catalog.test.js"],
            actionSummary: "Run the catalog metadata test",
            expectedOutcome: "Catalog metadata passes",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-1", "phase-2"],
        successCriteria: [],
      },
    ];

    const result = pipeline.deriveFromPlan(plan);
    expect(result.taskList?.items.map((item) => item.sourceRef)).toEqual([
      "phase-1-paths",
      "phase-verify-draft-1",
    ]);
    expect(result.taskList?.items.map((item) => item.phaseId)).toEqual([
      "phase-1",
      "phase-1",
    ]);
    expect(result.taskList?.items[0]?.status).toBe("active");
    expect(result.taskList?.items.map((item) => item.sourceRef)).not.toContain(
      "phase-verify-draft-2",
    );

    const afterPhaseOne = pipeline.refillFromPlan(
      {
        ...result.taskList!,
        items: result.taskList!.items.map((item) => ({
          ...item,
          status: "done" as const,
        })),
      },
      plan,
      undefined,
      ["phase-1-paths", "phase-verify-draft-1"],
    );
    expect(afterPhaseOne.taskList?.items.map((item) => item.sourceRef)).toContain(
      "phase-2-catalog",
    );
    expect(afterPhaseOne.taskList?.items.map((item) => item.sourceRef)).toContain(
      "phase-verify-draft-2",
    );
    expect(
      afterPhaseOne.taskList?.items.find((item) => item.status === "active")
        ?.sourceRef,
    ).toBe("phase-2-catalog");
  });

  it("copies every plan step targetRef onto the derived write list", () => {
    const plan = planWithSteps(1);
    plan.phases[0] = {
      ...plan.phases[0]!,
      name: "Change",
      steps: [
        {
          id: "fix-login",
          intent: "Fix TS2322 in Login.ts",
          targetRefs: ["src/auth/Login.ts", "src/auth/types.ts", "src/auth/Login.ts"],
          actionSummary: "Align the login payload type",
          expectedOutcome: "TS2322 is gone",
          riskLevel: "low",
        },
      ],
    };
    const result = pipeline.deriveFromPlan(plan);
    expect(result.taskList?.items[0]?.write).toEqual([
      "src/auth/Login.ts",
      "src/auth/types.ts",
    ]);
    expect(result.taskList?.items[0]?.detail).toContain(
      "Scope: src/auth/Login.ts, src/auth/types.ts",
    );
  });

  it("keeps the full write list of a plan step (up to the plan's write limit)", () => {
    const write = Array.from({ length: 16 }, (_, index) => `test/specs/s${index + 1}.spec.ts`);
    const plan = planWithSteps(1);
    plan.phases[0] = {
      ...plan.phases[0]!,
      name: "Change",
      steps: [
        {
          id: "tag-specs-1",
          intent: "Tag existing specs (part 1/2)",
          targetRefs: write,
          write,
          actionSummary: "Add profile tags",
          expectedOutcome: "Specs carry tags",
          riskLevel: "low",
        },
      ],
    };
    const result = pipeline.deriveFromPlan(plan);
    expect(DEFAULT_MAX_TASK_WRITE_PATHS).toBe(PLAN_STEP_PATH_LIMITS.write);
    expect(result.taskList?.items[0]?.write).toEqual(write);
    expect(buildTaskBriefFromList(result.taskList)?.write).toEqual(write);
  });

  it("copies plan step mustRead and affected onto the derived task item", () => {
    const plan = planWithSteps(1);
    plan.phases[0] = {
      ...plan.phases[0]!,
      name: "Change",
      steps: [
        {
          id: "fix-login",
          intent: "Fix TS2322 in Login.ts",
          targetRefs: ["src/auth/Login.ts"],
          mustRead: ["src/auth/types.ts", "src/auth/Login.ts"],
          affected: ["src/auth/LoginForm.tsx"],
          actionSummary: "Align the login payload type",
          expectedOutcome: "TS2322 is gone",
          riskLevel: "low",
        },
      ],
    };
    const result = pipeline.deriveFromPlan(plan);
    expect(result.taskList?.items[0]?.write).toEqual(["src/auth/Login.ts"]);
    expect(result.taskList?.items[0]?.mustRead).toEqual(["src/auth/types.ts"]);
    expect(result.taskList?.items[0]?.affected).toEqual([
      "src/auth/LoginForm.tsx",
    ]);
  });

  it("prefers explicit step.write and keeps mustRead out of settlement writes", () => {
    const plan = planWithSteps(1);
    plan.phases[0] = {
      ...plan.phases[0]!,
      name: "Change",
      steps: [
        {
          id: "audit-and-edit",
          intent: "Phase 1 — Freeze layout audit",
          targetRefs: [
            "packages/runner/src/loader.js",
            "cases/js/tasks/frontend/react/notes-api/task.yaml",
          ],
          write: ["packages/runner/src/loader.js"],
          mustRead: ["cases/js/tasks/frontend/react/notes-api/task.yaml"],
          actionSummary: "Edit loader.js; read case task.yaml for audit only",
          expectedOutcome: "Audit helper lands",
          riskLevel: "low",
        },
      ],
    };
    const result = pipeline.deriveFromPlan(plan);
    expect(result.taskList?.items[0]?.write).toEqual([
      "packages/runner/src/loader.js",
    ]);
    expect(result.taskList?.items[0]?.mustRead).toEqual([
      "cases/js/tasks/frontend/react/notes-api/task.yaml",
    ]);
  });

  it("keeps an explicit empty step.write so generated scope never becomes a settlement write", () => {
    const plan = planWithSteps(1);
    plan.phases[0] = {
      ...plan.phases[0]!,
      name: "Change",
      steps: [
        {
          id: "regenerate",
          intent: "Phase 2 — Regenerate catalog",
          targetRefs: [".generated/catalog/catalog.json"],
          write: [],
          actionSummary: "Run the catalog generator",
          expectedOutcome: "Catalog regenerated",
          riskLevel: "low",
        },
      ],
    };
    const result = pipeline.deriveFromPlan(plan);
    expect(result.taskList?.items[0]?.write ?? []).toEqual([]);
  });

  it("falls back to deferred discovery when no preferred work exists", () => {
    const plan = planWithSteps(1);
    plan.phases[0] = {
      ...plan.phases[0]!,
      name: "Discover",
      steps: [
        {
          id: "discover-only",
          intent: "Inspect failure evidence",
          targetRefs: ["src/failure.log"],
          actionSummary: "Read the failure evidence",
          expectedOutcome: "Failure evidence is known",
          riskLevel: "low",
        },
      ],
    };

    const result = pipeline.deriveFromPlan(plan);
    expect(result.status).toBe("applied");
    expect(result.taskList?.items.map((item) => item.title)).toEqual([
      "Inspect failure evidence failure.log",
    ]);
    expect(result.taskList?.items[0]?.status).toBe("active");
  });
});
