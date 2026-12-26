import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import { fakeLlm } from "../../../modules/planning/tests/planningHarness";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";
import { ensureActivePhaseDetail } from "../../helpers/plan/EnsureActivePhaseDetail";
import { StoreManager } from "../../helpers/store";

function outlinePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Add config-driven run profiles",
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
        id: "phase-1",
        name: "Profile Config",
        purpose: "Phase 1: Profile Config",
        steps: [
          {
            id: "phase-1-draft-1",
            intent: "Outline — Phase 1 — Profile Config",
            actionSummary: "Apply outline work in test/shared/config/runProfiles.ts",
            targetRefs: ["test/shared/config/runProfiles.ts"],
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
        purpose: "Phase 2: Profile CLI",
        steps: [
          {
            id: "phase-2-draft-1",
            intent: "Outline — Phase 2 — Profile CLI",
            actionSummary: "Apply outline work in package.json",
            targetRefs: ["package.json"],
            expectedOutcome: "Phase files updated",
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
    approvalRequired: true,
    processHintsApplied: [],
  };
}

describe("ensureActivePhaseDetail", () => {
  it("replaces a stale outline desk row with the detailed phase steps", async () => {
    const store = StoreManager.create("phase-detail-1");
    store.setSlice("planArtifact", outlinePlan());
    store.setSlice("campaignState", {
      schemaVersion: 1,
      objective: "Add config-driven run profiles",
      activePhaseId: "phase-1",
      completedPhaseIds: [],
      deskOpen: true,
    });
    store.setSlice("taskList", {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "phase-1-draft-1",
          title: "Outline — Phase 1 — Profile Config",
          status: "active",
          phaseId: "phase-1",
          sourceRef: "phase-1-draft-1",
          write: ["test/shared/config/runProfiles.ts"],
        },
      ],
    });

    const codes = await ensureActivePhaseDetail({
      store,
      input: { message: "Build the approved plan" },
      mode: "agent",
      deps: {
        planningLlm: fakeLlm([
          {
            content: JSON.stringify({
              steps: [
                {
                  intent: "Create the run profile registry",
                  actionSummary: "Add runProfiles.ts",
                  targetRefs: ["test/shared/config/runProfiles.ts"],
                  expectedOutcome: "Profiles are registered",
                },
              ],
            }),
            finishReason: "stop",
          },
        ]),
      },
    });

    const plan = store.getSlice<PlanArtifact>("planArtifact");
    const taskList = store.getSlice<{
      items: Array<{ sourceRef?: string; status: string }>;
    }>("taskList");

    expect(codes).toContain("plan_phase_detailed");
    expect(codes).toContain("tasklist_phase_detail_rematerialized");
    expect(plan?.phases[0]?.steps[0]?.id).toBe("phase-1_detail_1");
    expect(taskList?.items.map((item) => item.sourceRef)).toEqual([
      "phase-1_detail_1",
    ]);
    expect(taskList?.items[0]?.status).toBe("active");
  });
});
