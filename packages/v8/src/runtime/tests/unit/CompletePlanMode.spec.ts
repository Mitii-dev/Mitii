import { describe, expect, it } from "vitest";

import { evaluateGates } from "../../helpers/gates";

describe("completePlanMode / requirePlanApproval (D1 = A)", () => {
  it("plan mode ready plan suspends with host_build", () => {
    const verdict = evaluateGates("after_plan", {
      runId: "r1",
      mode: "plan",
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      hasReadyPlan: true,
    });
    expect(verdict).toMatchObject({
      action: "suspend",
      kind: "plan_approval_required",
      payload: {
        nextOnApprove: "host_build",
        planExitKind: "complete_plan_ready",
      },
    });
    expect(verdict?.reasonCodes).toContain("plan_exit_host_build_via_suspend");
  });

  it("agent route=plan with ready plan also suspends for Build", () => {
    const verdict = evaluateGates("after_plan", {
      runId: "r1",
      mode: "agent",
      route: "plan",
      planGate: "none",
      planningDepth: "visible",
      hasReadyPlan: true,
    });
    expect(verdict?.action).toBe("suspend");
    expect(verdict?.kind).toBe("plan_approval_required");
    expect(verdict?.payload?.nextOnApprove).toBe("host_build");
  });

  it("agent execute+visible+planGate suspends with replate_execute", () => {
    const verdict = evaluateGates("after_plan", {
      runId: "r1",
      mode: "agent",
      route: "execute",
      planGate: "required_before_execute",
      planningDepth: "visible",
      hasReadyPlan: true,
    });
    expect(verdict).toMatchObject({
      action: "suspend",
      kind: "plan_approval_required",
      payload: {
        nextOnApprove: "replate_execute",
        planExitKind: "suspend_plan_approval",
      },
    });
  });

  it("plan mode without ready plan does not suspend for Build", () => {
    const verdict = evaluateGates("after_plan", {
      runId: "r1",
      mode: "plan",
      route: "plan",
      planGate: "none",
      hasReadyPlan: false,
    });
    expect(verdict?.kind).not.toBe("plan_approval_required");
  });
});
