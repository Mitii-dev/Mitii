import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../planning";
import {
  evaluatePhaseOutcome,
  phaseOutcomeClaimSchema,
  TaskListPipeline,
  type TaskItem,
} from "../../index";

function planWithVerifyStep(step: Record<string, unknown>): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Fix the widget",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: { scope: "package", risk: "low", clarity: "clear", complexity: "simple", changeImpact: ["code"] },
    phases: [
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
            riskLevel: "low",
            ...step,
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
  } as PlanArtifact;
}

function verifyRow(plan: PlanArtifact): TaskItem {
  const row = new TaskListPipeline()
    .deriveFromPlan(plan)
    .taskList?.items.find((item) => item.sourceRef === "verify-widget");
  expect(row).toBeDefined();
  return { ...row!, status: "active" };
}

function settle(item: TaskItem, verifiedBy: string, ran: string) {
  return evaluatePhaseOutcome({
    item,
    claim: phaseOutcomeClaimSchema.parse({ outcome: "complete", summary: "checked", verifiedBy }),
    mutations: [],
    readPaths: [],
    commandRuns: [{ commandLine: ran, exitCode: 0 }],
  });
}

describe("a plan Verify step without a command", () => {
  it("keeps its prose as done-when and settles on the passing run the agent names", () => {
    const item = verifyRow(planWithVerifyStep({}));
    expect(item.verify).toBeUndefined();
    expect(item.doneWhen).toBe("Check: Run the focused test");
    expect(item.settleOn).toBe("verify");
    expect(settle(item, "pnpm vitest run src/widget.test.ts", "pnpm vitest run src/widget.test.ts").accepted).toBe(true);
    expect(settle(item, "pnpm lint", "pnpm vitest run src/widget.test.ts").reasonCode).toBe(
      "outcome_rejected_verify_missing",
    );
  });

  it("still judges a declared command only by its own run", () => {
    const item = verifyRow(planWithVerifyStep({ verification: "pnpm test" }));
    expect(item.verify).toBe("pnpm test");
    expect(settle(item, "node scripts/check.mjs", "node scripts/check.mjs").reasonCode).toBe(
      "outcome_rejected_verify_missing",
    );
    expect(settle(item, "pnpm test", "pnpm test").accepted).toBe(true);
  });
});
