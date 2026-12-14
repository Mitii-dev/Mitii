import { describe, expect, it } from "vitest";

import type { PlanArtifact } from "../../../modules/planning";
import { getPhase } from "../../helpers/campaign";
import {
  boundedLivingPlanRevise,
  buildPlanContentFingerprint,
  classifyPlanLivingDrift,
  LIVING_PLAN_REVISE_MAX,
  proposeLivingPlanTargetPatch,
} from "../../helpers/plan";
import { applyLivingPlanReviseOnPathDeny } from "../../helpers/plan/ApplyLivingPlanReviseOnStore";
import { StoreManager } from "../../helpers/store";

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
            actionSummary: "Add null check before submit",
            expectedOutcome: "No crash on empty form",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: ["login safe"],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: ["tests"], manualQa: [], commands: [] },
    approvalRequired: true,
    processHintsApplied: [],
    ...overrides,
  };
}

describe("boundedLivingPlanRevise (W9 / D19)", () => {
  it("skips when opt-out", () => {
    const result = boundedLivingPlanRevise({
      enabled: false,
      plan: samplePlan(),
      signal: { kind: "path_out_of_scope", path: "src/auth/Form.ts" },
    });
    expect(result.action).toBe("none");
    expect(result.reasonCodes).toContain("plan_living_revise_skipped_opt_out");
  });

  it("soft-adds a discovered path once and bumps fingerprint", () => {
    const plan = samplePlan();
    const before = buildPlanContentFingerprint(plan);
    const result = boundedLivingPlanRevise({
      enabled: true,
      plan,
      reviseCount: 0,
      signal: { kind: "path_out_of_scope", path: "src/auth/Form.ts" },
      runId: "run_1",
    });
    expect(result.action).toBe("bounded_revise_applied");
    expect(result.reviseCount).toBe(1);
    expect(result.reasonCodes).toContain("plan_living_revise_applied");
    expect(result.plan.phases[0].steps[0].targetRefs).toContain(
      "src/auth/Form.ts",
    );
    expect(result.contentFingerprint).toBeTruthy();
    expect(result.contentFingerprint).not.toBe(before);
    expect(result.planFingerprint).toContain(result.contentFingerprint!);
  });

  it("second revise becomes hard drift (budget)", () => {
    const result = boundedLivingPlanRevise({
      enabled: true,
      plan: samplePlan(),
      reviseCount: LIVING_PLAN_REVISE_MAX,
      signal: { kind: "path_out_of_scope", path: "src/auth/Other.ts" },
    });
    expect(result.action).toBe("hard_drift_suspend");
    expect(result.reasonCodes).toContain("plan_living_revise_budget_exhausted");
    expect(result.reasonCodes).toContain("plan_hard_drift_steer_required");
  });

  it("classifies objective change as hard drift", () => {
    const drift = classifyPlanLivingDrift({
      plan: samplePlan(),
      signal: {
        kind: "patch",
        patch: { objective: "Totally different goal" },
      },
    });
    expect(drift.drift).toBe("hard");
    expect(drift.reasonCodes).toContain("plan_hard_drift_objective");
  });

  it("getPhase reads the revised twin after soft living revise", () => {
    const prior = samplePlan();
    const patch = proposeLivingPlanTargetPatch({
      plan: prior,
      path: "src/auth/Form.ts",
    });
    expect(patch).toBeTruthy();
    const revised = boundedLivingPlanRevise({
      enabled: true,
      plan: prior,
      signal: { kind: "patch", patch: patch! },
      patch: patch!,
      runId: "run_g",
    });
    expect(revised.action).toBe("bounded_revise_applied");
    const pack = getPhase({
      plan: revised.plan,
      n: 1,
    });
    expect(pack).toBeTruthy();
    expect(pack!.phase.targetRefs).toContain("src/auth/Form.ts");
  });

  it("applyLivingPlanReviseOnPathDeny updates store for execute route", () => {
    const store = StoreManager.create("run_store");
    store.setSlice("planArtifact", samplePlan());
    store.setSlice("livingPlanReviseEnabled", true);
    store.setSlice("livingPlanReviseCount", 0);
    store.setSlice("campaignState", {
      schemaVersion: 1,
      objective: "Fix login null crash",
      activePhaseId: "p1",
      activePhaseName: "Change",
      completedPhaseIds: [],
      deskOpen: true,
    });
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      title: "Fix login null crash",
      items: [
        {
          id: "s1",
          title: "Patch Login.ts null guard",
          status: "active",
          sourceRef: "s1",
          phaseId: "p1",
          write: ["src/auth/Login.ts"],
          actionSummary: "Add null check before submit",
          doneWhen: "No crash on empty form",
        },
      ],
    });

    const result = applyLivingPlanReviseOnPathDeny({
      store,
      args: { path: "src/auth/Form.ts" },
      runId: "run_store",
      route: "execute",
    });
    expect(result?.action).toBe("bounded_revise_applied");
    const next = store.getSlice<PlanArtifact>("planArtifact");
    expect(next?.phases[0].steps[0].targetRefs).toContain("src/auth/Form.ts");
    expect(store.getSlice<number>("livingPlanReviseCount")).toBe(1);
    expect(store.getSlice<string>("activePlanBrief") ?? "").toContain(
      "src/auth/Form.ts",
    );
    expect(
      store.getSlice<{ items: Array<{ write?: string[] }> }>("taskList")?.items[0]
        ?.write,
    ).toContain("src/auth/Form.ts");
  });
});
