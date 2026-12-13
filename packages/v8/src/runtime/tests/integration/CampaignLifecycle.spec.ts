import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import { TaskListPipeline, type TaskList } from "../../../modules/task-list";
import {
  buildCampaignState,
  buildCarryBriefContext,
  carryTaskBrief,
  finishTaskCampaign,
  getPhase,
  serializePlanExecutionPack,
} from "../../helpers/campaign";
import { settleActiveTask } from "../../helpers/campaign/SettleActiveTask";
import { startPhaseAllocation } from "../../helpers/campaign/PhaseAllocation";
import { StoreManager } from "../../helpers/store";

function twoPhasePlan(): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Patch login and prove it",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: ["Keep password login"],
    rules: ["Do not change session storage"],
    outOfScope: ["SSO"],
    dimensions: {
      scope: "package",
      risk: "medium",
      clarity: "clear",
      complexity: "moderate",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-change",
        name: "Change",
        purpose: "Patch login",
        steps: [
          {
            id: "change-login",
            intent: "Patch login guard",
            targetRefs: ["src/auth/Login.ts"],
            likelyModify: ["src/auth/session.ts"],
            actionSummary: "Add a null guard before submit",
            expectedOutcome: "Empty form does not crash",
            riskLevel: "medium",
          },
          {
            id: "change-copy",
            intent: "Update login copy",
            targetRefs: ["src/auth/LoginCopy.ts"],
            actionSummary: "Keep the submit label visible while pending",
            expectedOutcome: "Pending label stays visible",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: ["Login stays usable"],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove login",
        steps: [
          {
            id: "verify-login",
            intent: "Verify login flow",
            targetRefs: ["src/auth/Login.ts"],
            actionSummary: "Run the login checks",
            expectedOutcome: "Login checks pass",
            verification: "pnpm test login",
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-change"],
        successCriteria: ["Checks pass"],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: ["login"], manualQa: [], commands: ["pnpm test"] },
    approvalRequired: true,
    processHintsApplied: [],
  };
}

describe("campaign lifecycle", () => {
  it("builds phase 1, carries the brief, settles tasks, advances, and finishes", () => {
    const plan = twoPhasePlan();
    const derived = new TaskListPipeline().deriveFromPlan(plan);
    expect(derived.taskList?.items.map((item) => item.sourceRef)).toEqual([
      "change-login",
      "change-copy",
    ]);
    expect(derived.taskList?.items[0]?.likelyModify).toEqual([
      "src/auth/session.ts",
    ]);

    const store = StoreManager.create("run_lifecycle");
    store.setSlice("planArtifact", plan);
    store.setSlice("savedPlanPath", ".mitii/plans/login-plan.md");
    store.setSlice("taskList", derived.taskList);
    const campaign = buildCampaignState({
      plan,
      taskList: derived.taskList,
    });
    store.setSlice("campaignState", campaign);
    store.setSlice(
      "phaseAllocation",
      startPhaseAllocation({ phaseId: "phase-change", nowMs: 1_000 }),
    );

    const firstPack = getPhase({ plan, campaign, n: "active" });
    expect(firstPack?.phaseId).toBe("phase-change");
    expect(serializePlanExecutionPack(firstPack!, ".mitii/plans/login-plan.md")).toContain(
      "Add a null guard before submit",
    );
    expect(serializePlanExecutionPack(firstPack!)).not.toContain("Run the login checks");

    const brief = carryTaskBrief(
      derived.taskList,
      store.getSlice("phaseAllocation"),
      "Verify",
      buildCarryBriefContext({
        campaign,
        plan,
        savedPlanPath: ".mitii/plans/login-plan.md",
      }),
    );
    expect(brief).toContain("Phase: 1/2 Change");
    expect(brief).toContain("Purpose: Patch login");
    expect(brief).toContain("Likely modify: src/auth/session.ts");
    expect(brief).toContain("Rules: Do not change session storage");
    expect(brief).toContain("Constraints: Keep password login");
    expect(brief).toContain("Out of scope: SSO");
    expect(brief).toContain("Plan: .mitii/plans/login-plan.md");
    expect(brief).toContain("Remaining in this phase: Update login copy");

    const afterFirst = settleActiveTask({
      taskList: store.getSlice<TaskList>("taskList")!,
      changedPaths: ["src/auth/Login.ts"],
      editsLanded: true,
      store,
    });
    expect(afterFirst.taskList.items.find((item) => item.sourceRef === "change-login")?.status).toBe(
      "done",
    );
    expect(afterFirst.taskList.items.find((item) => item.sourceRef === "change-copy")?.status).toBe(
      "active",
    );

    const afterSecond = settleActiveTask({
      taskList: store.getSlice<TaskList>("taskList")!,
      changedPaths: ["src/auth/LoginCopy.ts"],
      editsLanded: true,
      store,
    });
    const nextList = store.getSlice<TaskList>("taskList") ?? afterSecond.taskList;
    expect(nextList.items.some((item) => item.phaseId === "phase-verify")).toBe(true);

    const nextCampaign = store.getSlice<typeof campaign>("campaignState");
    const nextPack = getPhase({
      plan,
      campaign: nextCampaign,
      n: "active",
    });
    expect(nextPack?.phaseId).toBe("phase-verify");
    expect(nextPack?.previousContext.completedPhaseIds).toContain("phase-change");

    const verifyActive = nextList.items.find((item) => item.status === "active");
    expect(verifyActive?.sourceRef).toBe("verify-login");
    const afterVerify = settleActiveTask({
      taskList: nextList,
      verifyPassed: true,
      store,
    });
    const finished = store.getSlice<TaskList>("taskList") ?? afterVerify.taskList;
    expect(
      finishTaskCampaign({
        ...finished,
        items: finished.items.map((item) =>
          item.status === "done" || item.status === "skipped"
            ? item
            : { ...item, status: "done" as const },
        ),
      }).complete,
    ).toBe(true);
    expect(finishTaskCampaign(finished).complete || afterVerify.advanced).toBe(true);
  });
});
