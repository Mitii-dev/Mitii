import { describe, expect, it } from "vitest";

import { resolvePlatePlanningDepth } from "../../../modules/decision-policy/helpers/ResolvePlatePlanningDepth";
import { seedAgentTasks } from "../../../modules/task-list";
import { isolateNewAsk } from "../../helpers/campaign/IsolateNewAsk";
import {
  finishTaskCampaign,
  resolveCampaignFinishStatus,
} from "../../helpers/campaign/FinishTaskCampaign";
import { startPhaseAllocation, recordPhaseAllocation, phaseAllocationExhausted } from "../../helpers/campaign/PhaseAllocation";
import { rejectHollowPlan } from "../../helpers/plan/RejectHollowPlan";
import { buildSliceProgressHandoff } from "../../helpers/task/BuildSliceProgressHandoff";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

describe("rewrite scenario regressions", () => {
  it("routes a medium migrate ask to a visible plan and rejects a hollow Build", () => {
    const depth = resolvePlatePlanningDepth({
      planningHint: "medium",
      taskBand: "medium",
      primaryTaskIntent: "migrate",
      scope: "repository",
    });
    expect(depth.planningDepth).toBe("visible");

    const hollow = rejectHollowPlan({
      title: "Migrate case layout",
      openQuestions: ["Where should cases live?"],
      phases: [
        {
          name: "Change",
          steps: [
            {
              intent: "Apply the smallest coherent change",
              actionSummary: "Apply the smallest coherent change",
              targetRefs: [],
            },
          ],
        },
        {
          name: "Verify",
          steps: [
            {
              intent: "Run declared scripts",
              actionSummary: "case:new case:validate",
              targetRefs: [],
            },
          ],
        },
      ],
    });
    expect(hollow.ok).toBe(false);
  });

  it("keeps a blocked migrate finish incomplete instead of completed", () => {
    const blocked = {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan" as const,
      purpose: "execution" as const,
      items: [
        {
          id: "write-layout",
          title: "Write docs/CASE_LAYOUT.md",
          status: "done" as const,
          write: ["docs/CASE_LAYOUT.md"],
        },
        {
          id: "patch-layout",
          title: "Patch migrate script",
          status: "blocked" as const,
          write: ["scripts/migrate-case-layout.mjs"],
        },
      ],
    };
    expect(finishTaskCampaign(blocked).complete).toBe(false);
    expect(
      resolveCampaignFinishStatus({
        cancelling: false,
        suspendContinue: false,
        blockedRunner: false,
        taskList: blocked,
      }),
    ).toBe("suspended");
    expect(
      resolveCampaignFinishStatus({
        cancelling: false,
        suspendContinue: false,
        blockedRunner: false,
        taskList: {
          ...blocked,
          items: blocked.items.map((item) =>
            item.status === "blocked"
              ? { ...item, status: "active" as const }
              : item,
          ),
        },
      }),
    ).toBe("partially_completed");
  });

  it("starts a small case ask from the current request and drops leftover layout focus", () => {
    const depth = resolvePlatePlanningDepth({
      planningHint: "none",
      taskBand: "small",
      difficulty: "simple",
      scope: "single_location",
    });
    expect(depth.planningDepth).toBe("none");

    const brief = seedAgentTasks(
      "Add a new test case in frontend unique for the current case tree.",
    );
    expect(brief?.items[0]?.actionSummary).toContain("frontend unique");
    expect(JSON.stringify(brief)).not.toContain("CASE_LAYOUT.md");

    const isolated = isolateNewAsk({
      turnKind: "new",
      message: "add a new test case in frontend unique",
      dirtyPaths: ["docs/CASE_LAYOUT.md", "scripts/migrate-case-layout.mjs"],
    });
    expect(isolated.dropDirtyPaths).toBe(true);
    expect(isolated.focusHints).not.toContain("docs/CASE_LAYOUT.md");
    expect(isolated.focusHints).not.toContain("scripts/migrate-case-layout.mjs");
  });

  it("does not ask Continue for leftover plan rows and pauses an unfinished phase", () => {
    const handoff = buildSliceProgressHandoff({
      plan: {
        objective: "Migrate case layout",
        phases: [
          {
            id: "phase-change",
            name: "Change",
            steps: [
              { id: "s1", intent: "Write layout" },
              { id: "s2", intent: "Patch migrate script" },
            ],
          },
        ],
      },
      taskList: {
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "plan",
        purpose: "execution",
        items: [
          {
            id: "t1",
            title: "Write layout",
            status: "done",
            sourceRef: "s1",
          },
          {
            id: "t2",
            title: "Patch migrate script",
            status: "pending",
            sourceRef: "s2",
          },
        ],
      },
      appendLeftover: true,
      advancedThisTurnIds: ["t1"],
    });
    expect(handoff.nextAction).toBeUndefined();
    expect(handoff.leftoverAnswer).toMatch(/Patch migrate script/);
    expect(handoff.leftoverAnswer).not.toMatch(/say \*\*continue\*\*/i);

    let allocation = startPhaseAllocation({
      phaseId: "phase-change",
      limits: { maxModelCalls: 1, maxToolCalls: 4, maxLoopIterations: 4 },
      nowMs: 10,
    });
    allocation = recordPhaseAllocation(allocation, { modelCalls: 1 });
    expect(phaseAllocationExhausted(allocation, 20)).toBe("model_calls");
    expect(allocation.phaseId).toBe("phase-change");
  });
});
