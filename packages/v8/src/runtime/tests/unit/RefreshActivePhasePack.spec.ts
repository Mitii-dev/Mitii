import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";
import {
  currentPackedPhaseId,
  refreshActivePhasePack,
} from "../../helpers/campaign/RefreshActivePhasePack";
import { StoreManager } from "../../helpers/store";

const plan: PlanArtifact = {
  schemaVersion: PLANNING_SCHEMA_VERSION,
  objective: "Canonicalize case folders",
  assumptions: ["Keep IDs"],
  openQuestions: [],
  contextReviewed: [],
  constraints: ["Keep existing case IDs"],
  risks: [],
  alternatives: [],
  rollback: "Revert layout",
  approvalRequired: true,
  processHintsApplied: [],
  phases: [
    {
      id: "phase-1",
      name: "Freeze path contract",
      purpose: "Freeze the layout contract",
      steps: [
        {
          id: "phase-1-draft-1",
          intent: "Phase 1 — Freeze path contract",
          actionSummary: "Pin the path contract",
          targetRefs: ["packages/runner/src/paths.js"],
          expectedOutcome: "Path contract is frozen",
          riskLevel: "low" as const,
        },
      ],
      dependencies: [],
      successCriteria: [],
    },
    {
      id: "phase-2",
      name: "Make loader consume the contract",
      purpose: "Route loader through the path contract",
      steps: [
        {
          id: "phase-2-draft-1",
          intent: "Phase 2 — Make loader consume the contract",
          actionSummary: "Update loader discovery",
          targetRefs: ["packages/runner/src/loader.js"],
          expectedOutcome: "Loader uses describeCasePath",
          riskLevel: "low" as const,
        },
      ],
      dependencies: [],
      successCriteria: [],
    },
  ],
  dimensions: {
    scope: "module",
    risk: "low",
    clarity: "clear",
    complexity: "simple",
    changeImpact: ["code"],
  },
  verification: { checks: [], manualQa: [], commands: [] },
};

describe("refreshActivePhasePack", () => {
  it("injects the next phase packet after the active phase advances", () => {
    const store = StoreManager.create("phase-pack-refresh");
    store.setSlice("planArtifact", plan);
    store.setSlice("campaignState", {
      schemaVersion: 1,
      activePhaseId: "phase-1",
      completedPhaseIds: [],
    });
    store.setSlice("taskList", {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "phase-1-draft-1",
          title: "Phase 1 — Freeze path contract",
          status: "active",
          phaseId: "phase-1",
        },
      ],
    });

    const packedPhaseId = currentPackedPhaseId(store);
    expect(packedPhaseId).toBe("phase-1");
    expect(
      refreshActivePhasePack({
        store,
        packedPhaseId,
        savedPlanPath: ".mitii/plans/layout.md",
      }),
    ).toBeUndefined();

    store.setSlice("campaignState", {
      schemaVersion: 1,
      activePhaseId: "phase-2",
      completedPhaseIds: ["phase-1"],
    });
    store.setSlice("taskList", {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "phase-2-draft-1",
          title: "Phase 2 — Make loader consume the contract",
          status: "active",
          phaseId: "phase-2",
          write: ["packages/runner/src/loader.js"],
        },
      ],
    });

    const refreshed = refreshActivePhasePack({
      store,
      packedPhaseId,
      savedPlanPath: ".mitii/plans/layout.md",
    });
    expect(refreshed?.phaseId).toBe("phase-2");
    expect(refreshed?.content).toContain(
      "Execute pack — phase 2: Make loader consume the contract",
    );
    expect(refreshed?.content).toContain("### Active: Make loader consume the contract");
    expect(refreshed?.content).toContain("packages/runner/src/loader.js");
    expect(refreshed?.content).not.toContain("### Active: Freeze path contract");
  });
});
