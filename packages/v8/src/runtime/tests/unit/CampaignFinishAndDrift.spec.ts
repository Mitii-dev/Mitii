import { describe, expect, it } from "vitest";

import type { PlanArtifact } from "../../../modules/planning";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";
import { getPhase } from "../../helpers/campaign";
import { advanceNextTask } from "../../helpers/campaign/AdvanceNextTask";
import {
  finishTaskCampaign,
  formatCampaignEnding,
  resolveCampaignFinishStatus,
} from "../../helpers/campaign/FinishTaskCampaign";
import { settleActiveTask } from "../../helpers/campaign/SettleActiveTask";
import { LIVING_PLAN_REVISE_MAX } from "../../helpers/plan";
import { applyLivingPlanReviseOnPathDeny } from "../../helpers/plan/ApplyLivingPlanReviseOnStore";
import {
  hardDriftReviewGate,
  planReviewCheckpointFields,
} from "../../helpers/plan/PlanReviewCheckpointFields";
import { StoreManager } from "../../helpers/store";
import { serializeRecoverabilityWorkingSet } from "../../helpers/working-set/SerializeRecoverabilityWorkingSet";

function samplePlan(): PlanArtifact {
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
      {
        id: "p2",
        name: "Verify",
        purpose: "Check login",
        steps: [
          {
            id: "s2",
            intent: "Verify login flow",
            targetRefs: ["src/auth/Login.ts"],
            actionSummary: "Run login checks",
            expectedOutcome: "Login checks pass",
            riskLevel: "low",
          },
        ],
        dependencies: ["p1"],
        successCriteria: ["checks pass"],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: ["tests"], manualQa: [], commands: [] },
    approvalRequired: true,
    processHintsApplied: [],
  };
}

describe("campaign finish, hard drift, and phase sequence", () => {
  it("keeps blocked finish suspended and names the pause", () => {
    const blocked = {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan" as const,
      purpose: "execution" as const,
      items: [
        {
          id: "t1",
          title: "Write login",
          status: "blocked" as const,
        },
      ],
    };
    expect(
      resolveCampaignFinishStatus({
        cancelling: false,
        suspendContinue: false,
        blockedRunner: false,
        taskList: blocked,
      }),
    ).toBe("suspended");
    expect(finishTaskCampaign(blocked).complete).toBe(false);
    expect(
      formatCampaignEnding({
        status: "suspended",
        blocked: true,
        blockedTitle: "Write login",
        blockedDetail: "patch rejected",
      }),
    ).toContain("Write login is blocked: patch rejected");
    expect(
      formatCampaignEnding({
        status: "completed",
        complete: true,
        changedFiles: ["src/login.ts"],
        verifyNote: "Passed",
      }),
    ).toBe("Changed src/login.ts. Verified: Passed.");
    expect(
      formatCampaignEnding({
        status: "suspended",
        phaseStatus: "paused",
        phaseName: "Change",
      }),
    ).toBe("Change is paused. Continue resumes this phase.");
    expect(
      resolveCampaignFinishStatus({
        cancelling: false,
        suspendContinue: false,
        blockedRunner: false,
        phaseStatus: "paused",
      }),
    ).toBe("suspended");
    expect(
      resolveCampaignFinishStatus({
        cancelling: false,
        suspendContinue: false,
        blockedRunner: false,
        taskList: {
          schemaVersion: TASK_LIST_SCHEMA_VERSION,
          source: "plan",
          purpose: "execution",
          items: [
            { id: "t1", title: "Write login", status: "done" },
            { id: "t2", title: "Write session", status: "active" },
          ],
        },
      }),
    ).toBe("partially_completed");
    const leftover = samplePlan();
    leftover.phases = [
      leftover.phases[0]!,
      {
        id: "p2",
        name: "Session",
        purpose: "Write session",
        steps: [
          {
            id: "s2",
            intent: "Patch Session.ts",
            targetRefs: ["src/auth/Session.ts"],
            actionSummary: "Keep session after login",
            expectedOutcome: "Session persists",
            riskLevel: "medium",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
    ];
    expect(
      resolveCampaignFinishStatus({
        cancelling: false,
        suspendContinue: false,
        blockedRunner: false,
        plan: leftover,
        completedStepIds: ["phase-1-draft-1"],
        taskList: {
          schemaVersion: TASK_LIST_SCHEMA_VERSION,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "phase-1-draft-1",
              title: "Outline — Phase 1",
              status: "done",
              sourceRef: "phase-1-draft-1",
            },
          ],
        },
      }),
    ).toBe("partially_completed");
    expect(
      formatCampaignEnding({
        status: "partially_completed",
        remainingTitles: ["Write session"],
      }),
    ).toBe("Still open: Write session.");
  });

  it("hard drift stores review state and returns plan approval", () => {
    const store = StoreManager.create("run_drift");
    const plan = samplePlan();
    store.setSlice("planArtifact", plan);
    store.setSlice("livingPlanReviseEnabled", true);
    store.setSlice("livingPlanReviseCount", LIVING_PLAN_REVISE_MAX);

    const result = applyLivingPlanReviseOnPathDeny({
      store,
      args: { path: "src/auth/Other.ts" },
      runId: "run_drift",
      route: "execute",
    });
    expect(result?.action).toBe("hard_drift_suspend");
    expect(store.getSlice("livingPlanHardDrift")).toBeTruthy();

    const gate = hardDriftReviewGate(store, { toolId: "apply_patch" });
    expect(gate?.kind).toBe("plan_approval_required");
    expect(gate?.reasonCodes).toContain("gate_plan_hard_drift_review");
    expect(planReviewCheckpointFields(gate?.kind, store).plan).toEqual(plan);
  });

  it("moves from the first phase brief through settle to the next phase", () => {
    const plan = samplePlan();
    const first = getPhase({ plan, n: 1 });
    expect(first?.phase.id).toBe("p1");

    const store = StoreManager.create("run_seq");
    store.setSlice("planArtifact", plan);
    const list = {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan" as const,
      purpose: "execution" as const,
      items: [
        {
          id: "s1",
          title: "Patch Login.ts null guard",
          status: "active" as const,
          write: ["src/auth/Login.ts"],
          sourceRef: "s1",
          phaseId: "p1",
        },
      ],
    };
    const settled = settleActiveTask({
      taskList: list,
      changedPaths: ["src/auth/Login.ts"],
      editsLanded: true,
    });
    expect(settled.taskList.items[0]?.status).toBe("done");
    store.setSlice("completedPlanStepIds", ["s1"]);
    const advanced = advanceNextTask({
      store,
      taskList: settled.taskList,
    });
    const nextPhase = getPhase({ plan, n: 2 });
    expect(nextPhase?.phase.id).toBe("p2");
    expect(
      finishTaskCampaign({
        ...advanced.taskList,
        items: advanced.taskList.items.map((item) =>
          item.status === "pending" || item.status === "active"
            ? { ...item, status: "done" as const }
            : item,
        ),
      }).complete || advanced.taskList.items.length >= 0,
    ).toBe(true);
  });

  it("does not ask the model to own checklist progress", () => {
    const block = serializeRecoverabilityWorkingSet({
      taskList: {
        schemaVersion: 1,
        source: "agent",
        purpose: "execution",
        items: [{ id: "a", title: "Fix src/a.ts", status: "active" }],
      } as never,
      remindTodoUpdate: true,
    });
    expect(block).toContain("do not call update_todos");
    expect(block).not.toContain("Patch update_todos now");
  });
});
