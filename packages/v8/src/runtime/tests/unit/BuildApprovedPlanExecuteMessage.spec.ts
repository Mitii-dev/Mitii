import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import {
  buildApprovedPlanExecuteMessage,
  executeMessageForApprovedPlan,
} from "../../helpers/plan/BuildApprovedPlanExecuteMessage";

const plan = {
  schemaVersion: PLANNING_SCHEMA_VERSION,
  objective: "Add a --json flag to the cases CLI",
  assumptions: [],
  openQuestions: [],
  contextReviewed: [],
  constraints: [],
  dimensions: {
    scope: "multi_file",
    risk: "low",
    clarity: "clear",
    complexity: "moderate",
    changeImpact: [],
  },
  phases: [],
  risks: [],
  alternatives: [],
  verification: { checks: [], manualQa: [], commands: [] },
  approvalRequired: true,
  processHintsApplied: [],
} as PlanArtifact;

describe("approved plan execute message", () => {
  it("authorizes implementation while keeping the original request as context", () => {
    const message = buildApprovedPlanExecuteMessage({
      originalMessage:
        "Plan adding a --json flag to the cases CLI so inventory output is machine-readable. Do not implement.",
      objective: plan.objective,
    });
    expect(message.startsWith("Implement the approved plan.")).toBe(true);
    expect(message).toContain("authorizes implementation");
    expect(message).toContain("Do not implement.");
    expect(message).toContain(plan.objective);
  });

  it("rewrites an execute turn that still carries the planning request", () => {
    const message = executeMessageForApprovedPlan({
      message:
        "Plan adding a --json flag to the cases CLI so inventory output is machine-readable. Do not implement.",
      route: "execute",
      plan,
    });
    expect(message).toContain("Implement the approved plan.");
    expect(
      executeMessageForApprovedPlan({
        message: "Plan the change. Do not implement.",
        route: "plan",
        plan,
      }),
    ).toBe("Plan the change. Do not implement.");
  });

  it("leaves an implementation request unchanged", () => {
    const current = "Implement the approved plan.\n\nObjective: Add the flag";
    expect(
      buildApprovedPlanExecuteMessage({
        originalMessage: current,
        objective: plan.objective,
      }),
    ).toBe(current);
  });
});
