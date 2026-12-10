import { describe, expect, it } from "vitest";

import { resolveCampaignSurface } from "../../helpers/host-offer/ResolveCampaignSurface";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

const openDesk = {
  schemaVersion: TASK_LIST_SCHEMA_VERSION,
  source: "plan" as const,
  purpose: "execution" as const,
  title: "Campaign",
  items: [
    { id: "s1", title: "Desugar http", status: "done" as const },
    { id: "s2", title: "Session continuity", status: "pending" as const },
  ],
};

const repairDesk = {
  schemaVersion: TASK_LIST_SCHEMA_VERSION,
  source: "agent" as const,
  purpose: "execution" as const,
  title: "Verification repair",
  items: [
    {
      id: "repair_fix",
      title: "Verification failed · api.test.js",
      status: "active" as const,
    },
    {
      id: "repair_reverify",
      title: "Re-run verification",
      status: "pending" as const,
    },
  ],
};

const pathDumpDesk = {
  schemaVersion: TASK_LIST_SCHEMA_VERSION,
  source: "plan" as const,
  purpose: "execution" as const,
  items: [
    {
      id: "slice_1",
      title: "`folders` and `folders/files`",
      status: "active" as const,
    },
  ],
};

describe("resolveCampaignSurface", () => {
  it("hides all CTAs in ask even with a sticky open desk", () => {
    const surface = resolveCampaignSurface({
      mode: "ask",
      taskList: openDesk,
      nextAction: {
        kind: "continue_checklist",
        prompt: "Continue with plan item 2/2: Session continuity",
      },
      hasPendingPlan: true,
    });
    expect(surface.effectiveMode).toBe("ask");
    expect(surface.offer.kind).toBe("none");
    expect(surface.showPlanStripContinue).toBe(false);
    expect(surface.showContinueBar).toBe(false);
    expect(surface.showVerifyRepair).toBe(false);
    expect(surface.showBuild).toBe(false);
    expect(surface.allowCarryDesk).toBe(false);
    expect(surface.allowPersistDesk).toBe(false);
  });

  it("maps review uiMode to ask (no CTAs)", () => {
    const surface = resolveCampaignSurface({
      mode: "agent",
      uiMode: "review",
      taskList: openDesk,
    });
    expect(surface.effectiveMode).toBe("ask");
    expect(surface.offer.kind).toBe("none");
  });

  it("maps database readonly to ask and readwrite to agent", () => {
    expect(
      resolveCampaignSurface({
        mode: "ask",
        uiMode: "database",
        databaseReadwrite: false,
        taskList: openDesk,
      }).effectiveMode,
    ).toBe("ask");
    const rw = resolveCampaignSurface({
      mode: "ask",
      uiMode: "database",
      databaseReadwrite: true,
      taskList: openDesk,
    });
    expect(rw.effectiveMode).toBe("agent");
    expect(rw.offer.kind).toBe("none");
    expect(rw.showPlanStripContinue).toBe(false);
  });

  it("plan mode: Build only when pending and not approved-gated", () => {
    const build = resolveCampaignSurface({
      mode: "plan",
      hasPendingPlan: true,
      executionStarted: false,
      taskList: openDesk,
    });
    expect(build.showBuild).toBe(true);
    expect(build.showPlanStripContinue).toBe(false);
    expect(build.showContinueBar).toBe(false);
    expect(build.offer.kind).toBe("none");
    // Idle Plan-ready: Build bar owns UX — no second follow strip.
    expect(build.showPlanFollowReadonly).toBe(false);

    const busy = resolveCampaignSurface({
      mode: "plan",
      hasPendingPlan: true,
      busy: true,
    });
    expect(busy.showBuild).toBe(false);
    expect(busy.showPlanFollowReadonly).toBe(true);

    const midRun = resolveCampaignSurface({
      mode: "plan",
      hasPendingPlan: true,
      executionStarted: true,
      busy: false,
    });
    expect(midRun.showBuild).toBe(false);
    expect(midRun.showPlanFollowReadonly).toBe(true);

    const clarifying = resolveCampaignSurface({
      mode: "plan",
      hasPendingPlan: true,
      suspensionKind: "clarification_required",
    });
    expect(clarifying.showBuild).toBe(false);

    const gated = resolveCampaignSurface({
      mode: "plan",
      hasPendingPlan: true,
      suspensionKind: "plan_approval_required",
    });
    expect(gated.showBuild).toBe(false);
    expect(gated.showPlanFollowReadonly).toBe(false);
  });

  it("agent: open checklist does not show Continue chips (typed continue only)", () => {
    const surface = resolveCampaignSurface({
      mode: "agent",
      taskList: openDesk,
    });
    expect(surface.offer.kind).toBe("none");
    expect(surface.showPlanStripContinue).toBe(false);
    expect(surface.showContinueBar).toBe(false);
    expect(surface.showVerifyRepair).toBe(false);
    expect(surface.allowCarryDesk).toBe(true);
  });

  it("agent: continue_checklist nextAction is suppressed (plan-route Build owns CTAs)", () => {
    const surface = resolveCampaignSurface({
      mode: "agent",
      taskList: openDesk,
      nextAction: {
        kind: "continue_checklist",
        prompt: "Continue",
      },
    });
    expect(surface.offer.kind).toBe("none");
    expect(surface.showPlanStripContinue).toBe(false);
    expect(surface.showVerifyRepair).toBe(false);
  });

  it("agent: repair desk yields Fix verification", () => {
    const surface = resolveCampaignSurface({
      mode: "agent",
      taskList: repairDesk,
      nextAction: {
        kind: "verify_repair",
        prompt: "Fix verification for api.test.js",
      },
    });
    expect(surface.offer.kind).toBe("verify_repair");
    expect(surface.showVerifyRepair).toBe(true);
    expect(surface.showPlanStripContinue).toBe(false);
    expect(surface.showContinueBar).toBe(false);
  });

  it("agent: path-dump desk yields none", () => {
    const surface = resolveCampaignSurface({
      mode: "agent",
      taskList: pathDumpDesk,
      nextAction: { kind: "continue_checklist", prompt: "Continue" },
    });
    expect(surface.offer.kind).toBe("none");
    expect(surface.showPlanStripContinue).toBe(false);
    expect(surface.allowPersistDesk).toBe(false);
  });

  it("agent: Build when pending plan and execution not started", () => {
    const surface = resolveCampaignSurface({
      mode: "agent",
      hasPendingPlan: true,
      executionStarted: false,
    });
    expect(surface.showBuild).toBe(true);
  });
});
