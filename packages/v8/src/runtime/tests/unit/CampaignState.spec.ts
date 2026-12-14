import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";
import {
  advanceCampaignPhase,
  buildCampaignState,
  syncCampaignStateOnStore,
} from "../../helpers/campaign";

function multiPhasePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Rewrite auth and session",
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
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Implement",
        steps: [
          {
            id: "change-auth",
            intent: "Rewrite auth module",
            targetRefs: ["src/auth.ts"],
            actionSummary: "Replace auth",
            expectedOutcome: "Auth rewritten",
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
            id: "verify-auth",
            intent: "Verify auth module",
            targetRefs: ["src/auth.test.ts"],
            actionSummary: "Run auth tests",
            expectedOutcome: "Tests pass",
            riskLevel: "low",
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
}

describe("CampaignState", () => {
  it("builds activePhaseId on the first preferred work phase", () => {
    const plan = multiPhasePlan();
    const campaign = buildCampaignState({
      plan,
      taskList: {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "plan",
        purpose: "execution",
        items: [
          {
            id: "change-auth",
            title: "Rewrite auth module auth.ts",
            status: "active",
            sourceRef: "change-auth",
          },
        ],
      },
    });
    expect(campaign?.activePhaseId).toBe("phase-change");
    expect(campaign?.activePhaseName).toBe("Change");
    expect(campaign?.deskOpen).toBe(true);
  });

  it("starts a named plan on the first implementation phase", () => {
    const plan = multiPhasePlan();
    plan.phases = [
      {
        id: "phase-1",
        name: "Canonicalize path resolution",
        purpose: "Resolve paths",
        steps: [
          {
            id: "phase-1-paths",
            intent: "Canonicalize loader paths",
            targetRefs: ["src/paths.js"],
            actionSummary: "Resolve paths",
            expectedOutcome: "Paths resolve",
            riskLevel: "low",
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
            id: "phase-verify-draft-1",
            intent: "Phase 1 — Verify loader contract",
            targetRefs: ["src/paths.test.js"],
            actionSummary: "Run the loader test",
            expectedOutcome: "Loader test passes",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ];
    const campaign = buildCampaignState({ plan });
    expect(campaign?.activePhaseId).toBe("phase-1");
    expect(campaign?.activePhaseName).toBe("Canonicalize path resolution");
  });

  it("advances to Verify after Change drains", () => {
    const plan = multiPhasePlan();
    const current = buildCampaignState({
      plan,
      completedStepIds: ["change-auth"],
    });
    expect(current?.activePhaseId).toBe("phase-verify");

    const prior = buildCampaignState({ plan })!;
    const advanced = advanceCampaignPhase({
      plan,
      current: prior,
      completedStepIds: ["change-auth"],
      taskList: {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "plan",
        purpose: "execution",
        items: [
          {
            id: "change-auth",
            title: "Rewrite auth module auth.ts",
            status: "done",
            sourceRef: "change-auth",
          },
        ],
      },
    });
    expect(advanced?.activePhaseId).toBe("phase-verify");
    expect(advanced?.completedPhaseIds).toContain("phase-change");
  });

  it("syncCampaignStateOnStore writes campaignState + activePhaseId", () => {
    const slices = new Map<string, unknown>();
    const store = {
      getSlice: <T>(key: string) => slices.get(key) as T | undefined,
      setSlice: (key: string, value: unknown) => {
        if (value === undefined) slices.delete(key);
        else slices.set(key, value);
      },
    };
    const plan = multiPhasePlan();
    store.setSlice("planArtifact", plan);
    store.setSlice("taskList", {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "change-auth",
          title: "Rewrite auth module auth.ts",
          status: "active",
          sourceRef: "change-auth",
        },
      ],
    });
    const synced = syncCampaignStateOnStore({ store, plan });
    expect(synced.campaign?.activePhaseId).toBe("phase-change");
    expect(store.getSlice("activePhaseId")).toBe("phase-change");
    expect(store.getSlice("campaignState")).toMatchObject({
      activePhaseId: "phase-change",
      deskOpen: true,
    });
  });
});
