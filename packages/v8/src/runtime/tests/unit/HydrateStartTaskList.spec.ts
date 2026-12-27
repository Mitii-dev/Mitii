import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION } from "../../../modules/planning";
import {
  hasOpenExecutionChecklist,
  hydrateStartTaskList,
} from "../../helpers/task";
import { StoreManager } from "../../helpers/store";

describe("hydrateStartTaskList", () => {
  it("loads host execution checklist on Continue turns", () => {
    const store = StoreManager.create("hydrate-1");
    const result = hydrateStartTaskList({
      store,
      start: {
        message: "Continue: finish remaining checklist (2 open)",
        turnKind: "continue",
        taskList: {
          schemaVersion: 1,
          source: "agent",
          purpose: "execution",
          items: [
            { id: "slice_1", title: "HTTP desugar", status: "done" },
            { id: "slice_2", title: "React cases", status: "pending" },
          ],
        },
        completedPlanStepIds: ["slice_1"],
      },
    });
    expect(result.hydrated).toBe(true);
    expect(result.reasonCodes).toContain("desk_carry_continue_prompt");
    expect(hasOpenExecutionChecklist(store.getSlice("taskList"))).toBe(true);
    expect(store.getSlice<string[]>("completedPlanStepIds")).toEqual([
      "slice_1",
    ]);
  });

  it("restores the approved plan on Continue so later phases can refill", () => {
    const store = StoreManager.create("hydrate-plan");
    const result = hydrateStartTaskList({
      store,
      start: {
        message: "continue",
        taskList: {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "phase-1-draft-1",
              title: "Phase 1 — Freeze the layout",
              status: "done",
            },
            {
              id: "phase-2-draft-1",
              title: "Phase 2 — Add a path classifier",
              status: "active",
            },
          ],
        },
        approvedPlan: {
          schemaVersion: 1,
          objective: "Canonicalize case folders",
          phases: [
            {
              id: "phase-1",
              name: "Freeze the layout contract in docs",
              steps: [
                {
                  id: "phase-1-draft-1",
                  intent: "Phase 1 — Freeze the layout contract in docs",
                  actionSummary: "Rewrite the layout section",
                  targetRefs: ["docs/AUTHORING.md"],
                },
              ],
            },
          ],
        },
      },
    });
    expect(result.reasonCodes).toContain("plan_hydrated_from_start");
    expect(
      store.getSlice<{ objective?: string }>("planArtifact")?.objective,
    ).toBe("Canonicalize case folders");
  });

  it("ignores discovery-only host lists for open-checklist signal", () => {
    expect(
      hasOpenExecutionChecklist({
        schemaVersion: 1,
        source: "discovery",
        purpose: "discovery",
        items: [{ id: "a", title: "Find entry", status: "pending" }],
      }),
    ).toBe(false);
  });

  it("drops leftover layout paths on a new small ask", () => {
    const store = StoreManager.create("hydrate-new-ask");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "layout",
          title: "Migrate layout",
          status: "active",
          write: ["docs/CASE_LAYOUT.md"],
        },
      ],
    });
    hydrateStartTaskList({
      store,
      start: {
        message: "add a new test case",
        turnKind: "new",
        taskList: {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "layout",
              title: "Migrate layout",
              status: "active",
              write: ["docs/CASE_LAYOUT.md", "scripts/migrate-case-layout.mjs"],
              likelyModify: ["docs/CASE_LAYOUT.md"],
              mustRead: ["docs/CASE_LAYOUT.md"],
            },
          ],
        },
      },
    });
    expect(store.getSlice("taskList")).toBeUndefined();
    expect(store.getSlice<string[]>("leftoverCampaignPaths")).toEqual([
      "docs/CASE_LAYOUT.md",
      "scripts/migrate-case-layout.mjs",
    ]);
    expect(store.getSlice<string[]>("leftoverCampaignPaths")).toContain(
      "docs/CASE_LAYOUT.md",
    );
  });

  it("keeps a checkpoint-hydrated desk on Continue with the original ask", () => {
    const store = StoreManager.create("hydrate-continue-original");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "phase-1-draft-1",
          title: "Phase 1 — Loader guard",
          status: "done",
        },
        {
          id: "phase-3-draft-1",
          title: "Phase 3 — Move legacy cases",
          status: "active",
          write: [
            "cases/legacy/js/tasks/backend/nest/auth/roles-guard/task.yaml",
          ],
        },
      ],
    });
    store.setSlice("campaignState", {
      schemaVersion: 1,
      activePhaseId: "phase-3",
      deskOpen: true,
    });
    const result = hydrateStartTaskList({
      store,
      start: {
        message:
          "Rewrite mitii-bench’s case/folder structure into one clear layout and propose a phased migration.",
        turnKind: "continue",
      },
    });
    expect(result.reasonCodes).toContain("desk_carry_continue_turn");
    expect(store.getSlice<{ activeId?: string }>("taskList")).toMatchObject({
      source: "plan",
    });
    expect(
      store
        .getSlice<{ items: Array<{ id: string; status: string }> }>("taskList")
        ?.items.find((item) => item.status === "active")?.id,
    ).toBe("phase-3-draft-1");
    expect(store.getSlice("campaignState")).toMatchObject({
      activePhaseId: "phase-3",
    });
  });

  it("drops sticky campaign desk on non-Continue turns", () => {
    const store = StoreManager.create("hydrate-drop");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        { id: "slice_1", title: "Edit AUTHORING.md", status: "active" },
        { id: "slice_2", title: "Edit http-check.js", status: "pending" },
      ],
    });
    store.setSlice("campaignState", {
      schemaVersion: 1,
      activePhaseId: "phase-change",
      deskOpen: true,
    });
    const result = hydrateStartTaskList({
      store,
      start: {
        message: "can you remove pending changes in git which are not staged",
        turnKind: "follow_up",
        taskList: {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            { id: "slice_1", title: "Edit AUTHORING.md", status: "active" },
          ],
        },
      },
    });
    expect(result.reasonCodes).toContain("desk_drop_non_continue_turn");
    expect(store.getSlice("taskList")).toBeUndefined();
    expect(store.getSlice("campaignState")).toBeUndefined();
    expect(hasOpenExecutionChecklist(store.getSlice("taskList"))).toBe(false);
  });

  it("reopens a phase blocked in a prior run when the user continues", () => {
    const store = StoreManager.create("hydrate-blocked");
    store.setSlice("phaseBlocker", { taskId: "p2", summary: "needs auth" });
    const result = hydrateStartTaskList({
      store,
      start: {
        message: "continue",
        turnKind: "continue",
        taskList: {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            { id: "p1", title: "Phase 1", status: "done" },
            { id: "p2", title: "Phase 2", status: "blocked" },
            { id: "p3", title: "Phase 3", status: "pending" },
          ],
        },
      },
    });
    expect(result.reasonCodes).toContain("desk_blocked_phase_reopened");
    expect(store.getSlice("phaseBlocker")).toBeUndefined();
    const items =
      store.getSlice<{ items: Array<{ id: string; status: string }> }>(
        "taskList",
      )?.items ?? [];
    expect(items.map((item) => item.status)).toEqual([
      "done",
      "active",
      "pending",
    ]);
  });

  it("does not reopen environment-limited rows; Continue moves to the next pending row", () => {
    const store = StoreManager.create("hydrate-env-limited");
    const result = hydrateStartTaskList({
      store,
      start: {
        message: "continue",
        turnKind: "continue",
        taskList: {
          schemaVersion: 1,
          source: "plan",
          purpose: "execution",
          items: [
            { id: "p1", title: "Phase 1", status: "done" },
            { id: "v1", title: "Smoke", status: "blocked", blockedBy: "environment", verify: "npm run e2e" },
            { id: "v2", title: "Regression", status: "blocked", blockedBy: "environment", verify: "npm run e2e -- full" },
            { id: "p3", title: "Docs", status: "pending" },
          ],
        },
      },
    });
    expect(result.reasonCodes).not.toContain("desk_blocked_phase_reopened");
    expect(result.reasonCodes).toContain("desk_environment_limited_phase_skipped");
    const items =
      store.getSlice<{ items: Array<{ id: string; status: string }> }>("taskList")?.items ?? [];
    expect(items.map((item) => item.status)).toEqual(["done", "blocked", "blocked", "active"]);
  });

  it("leaves a desk with only environment-limited rows closed", () => {
    const store = StoreManager.create("hydrate-env-limited-closed");
    const taskList = {
      schemaVersion: 1 as const,
      source: "plan" as const,
      purpose: "execution" as const,
      items: [
        { id: "p1", title: "Phase 1", status: "done" as const },
        { id: "v1", title: "Smoke", status: "blocked" as const, blockedBy: "environment" as const },
      ],
    };
    expect(hasOpenExecutionChecklist(taskList)).toBe(false);
    const result = hydrateStartTaskList({
      store,
      start: { message: "continue", turnKind: "continue", taskList },
    });
    expect(result.reasonCodes).not.toContain("desk_blocked_phase_reopened");
    expect(result.reasonCodes).not.toContain("desk_environment_limited_phase_skipped");
  });

  it("drops a verify-repair desk whose command was never a declared plan check", () => {
    const store = StoreManager.create("hydrate-undeclared-repair");
    const result = hydrateStartTaskList({
      store,
      start: {
        message: "Fix verification for npm run test:profile -- nope desktop --dry-run",
        turnKind: "continue",
        approvedPlan: {
          schemaVersion: PLANNING_SCHEMA_VERSION,
          objective: "Add profiles",
          assumptions: [],
          openQuestions: [],
          contextReviewed: [],
          constraints: [],
          dimensions: {
            scope: "repository",
            risk: "medium",
            clarity: "clear",
            complexity: "complex",
            changeImpact: ["code"],
          },
          phases: [
            {
              id: "phase-verify",
              name: "Verify",
              purpose: "Prove",
              steps: [
                {
                  id: "verify-smoke",
                  intent: "Dry-run smoke",
                  targetRefs: ["package.json"],
                  actionSummary: "Dry-run smoke",
                  expectedOutcome: "Smoke resolves",
                  verification: "npm run test:profile -- smoke desktop --dry-run",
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
        },
        taskList: {
          schemaVersion: 1,
          source: "agent",
          purpose: "execution",
          title: "Verification repair",
          items: [
            {
              id: "repair_fix",
              title:
                "Verification failed · npm run test:profile -- nope desktop --dry-run",
              status: "active",
              detail:
                "Failed via probe — Command: npm run test:profile -- nope desktop --dry-run",
            },
            {
              id: "repair_reverify",
              title: "Re-run verification",
              status: "pending",
            },
          ],
        },
      },
    });
    expect(result.reasonCodes).toContain(
      "tasklist_dropped_undeclared_verify_repair",
    );
    expect(store.getSlice("taskList")).toBeUndefined();
  });

  it("counts a blocked phase as open work", () => {
    expect(
      hasOpenExecutionChecklist({
        schemaVersion: 1,
        source: "plan",
        purpose: "execution",
        items: [{ id: "p2", title: "Phase 2", status: "blocked" }],
      }),
    ).toBe(true);
  });
});
