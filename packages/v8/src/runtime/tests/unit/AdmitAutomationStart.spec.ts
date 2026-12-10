import { describe, expect, it } from "vitest";

import { admitAutomationStart } from "../../helpers/admission/AdmitAutomationStart";

describe("admitAutomationStart (W7 / D5)", () => {
  it("allows interactive plan mode", () => {
    expect(
      admitAutomationStart({ mode: "plan", origin: "user" }).ok,
    ).toBe(true);
  });

  it("rejects automation plan mode", () => {
    const result = admitAutomationStart({
      mode: "plan",
      origin: "automation",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reasonCodes).toContain(
      "admission_reject_automation_plan_mode",
    );
  });

  it("rejects api plan mode", () => {
    const result = admitAutomationStart({ mode: "plan", origin: "api" });
    expect(result.ok).toBe(false);
  });

  it("allows automation agent mode", () => {
    expect(
      admitAutomationStart({ mode: "agent", origin: "automation" }).ok,
    ).toBe(true);
  });

  it("rejects automation auto-Build without planDecision", () => {
    const result = admitAutomationStart({
      mode: "agent",
      origin: "automation",
      suspensionKind: "plan_approval_required",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reasonCodes).toContain(
      "admission_reject_automation_plan_build",
    );
  });

  it("allows host Build resume with explicit approve", () => {
    expect(
      admitAutomationStart({
        mode: "agent",
        origin: "api",
        suspensionKind: "plan_approval_required",
        planDecision: "approve",
      }).ok,
    ).toBe(true);
  });
});
