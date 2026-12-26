import { describe, expect, it } from "vitest";

import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";
import { ensureExecuteDeskFromPlan } from "../../helpers/plan/EnsureExecuteDeskFromPlan";
import { StoreManager } from "../../helpers/store";

const plan = {
  schemaVersion: 1 as const,
  objective: "Canonicalize case folders",
  phases: [
    {
      id: "phase-1",
      name: "Freeze the layout contract in docs",
      steps: [
        {
          id: "phase-1-draft-1",
          intent: "Phase 1 — Freeze the layout contract in docs",
          actionSummary: "Rewrite the layout section of the authoring docs",
          targetRefs: ["docs/AUTHORING.md", "README.md"],
          expectedOutcome:
            "`docs/AUTHORING.md` and `README.md` describe one canonical layout.",
        },
      ],
    },
    {
      id: "phase-2",
      name: "Add a path classifier and layout field",
      steps: [
        {
          id: "phase-2-draft-1",
          intent: "Phase 2 — Add a path classifier",
          actionSummary: "Add caseLayoutOf to the path helpers",
          targetRefs: ["packages/runner/src/paths.js", "packages/runner/src/loader.js"],
        },
      ],
    },
    {
      id: "phase-verify",
      name: "Verify",
      steps: [
        {
          id: "phase-verify-draft-1",
          intent: "Phase 1 — verify contract extraction kept discovery identical",
          actionSummary: "Run the loader contract checks",
          targetRefs: ["packages/runner/test/loader.test.js"],
          expectedOutcome: "Loader tests pass",
        },
        {
          id: "phase-verify-draft-2",
          intent: "Phase 2 — verify writers produce observed canonical paths",
          actionSummary: "Run the writer path checks",
          targetRefs: ["packages/runner/src/paths.js"],
          expectedOutcome: "Writer paths stay canonical",
        },
      ],
    },
  ],
};

describe("ensureExecuteDeskFromPlan", () => {
  it("materializes the first plan phase before execute tools run", () => {
    const store = StoreManager.create("execute-desk-1");
    store.setSlice("planArtifact", plan);

    const codes = ensureExecuteDeskFromPlan({
      store,
      route: "execute",
    });

    const taskList = store.getSlice<{
      items: Array<{ phaseId?: string; status: string; write?: string[] }>;
    }>("taskList");
    expect(codes).toContain("tasklist_execute_desk_ready");
    expect(taskList?.items[0]?.phaseId).toBe("phase-1");
    expect(taskList?.items[0]?.status).toBe("active");
    expect(taskList?.items[0]?.write).toEqual([
      "docs/AUTHORING.md",
      "README.md",
    ]);
    expect(taskList?.items.some((item) => item.phaseId === "phase-2")).toBe(
      false,
    );
    expect(
      taskList?.items.some((item) =>
        (item as { sourceRef?: string }).sourceRef === "phase-verify-draft-1" ||
        item.phaseId === "phase-1",
      ),
    ).toBe(true);
    expect(taskList?.items.map((item) => item.phaseId)).toEqual([
      "phase-1",
      "phase-1",
    ]);
    expect(
      store.getSlice<{ activePhaseId?: string }>("campaignState")?.activePhaseId,
    ).toBe("phase-1");
  });

  it("keeps an in-progress sealed execution desk", () => {
    const store = StoreManager.create("execute-desk-2");
    store.setSlice("planArtifact", plan);
    const current = {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan" as const,
      purpose: "execution" as const,
      items: [
        {
          id: "phase-2-draft-1",
          title: "Phase 2 — Add a path classifier",
          status: "active" as const,
          phaseId: "phase-2",
          write: ["packages/runner/src/paths.js"],
        },
      ],
    };
    store.setSlice("taskList", current);

    ensureExecuteDeskFromPlan({ store, route: "execute" });

    expect(store.getSlice("taskList")).toEqual(current);
  });

  it("plants the next phase when a carried plan desk has drained", () => {
    const store = StoreManager.create("execute-desk-4");
    store.setSlice("planArtifact", plan);
    store.setSlice("completedPlanStepIds", [
      "phase-1-draft-1",
      "phase-verify-draft-1",
    ]);
    store.setSlice("taskList", {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "phase-1-draft-1",
          title: "Phase 1 — Freeze the layout contract in docs",
          status: "done",
          phaseId: "phase-1",
          sourceRef: "phase-1-draft-1",
          write: ["docs/AUTHORING.md", "README.md"],
        },
        {
          id: "phase-verify-draft-1",
          title: "Phase 1 — verify contract extraction",
          status: "done",
          phaseId: "phase-1",
          sourceRef: "phase-verify-draft-1",
          write: ["packages/runner/test/loader.test.js"],
        },
      ],
    });

    const codes = ensureExecuteDeskFromPlan({ store, route: "execute" });
    const taskList = store.getSlice<{
      items: Array<{ phaseId?: string; status: string; sourceRef?: string }>;
    }>("taskList");

    expect(codes).toContain("tasklist_execute_desk_refilled");
    expect(taskList?.items.some((item) => item.status === "active")).toBe(true);
    expect(
      taskList?.items.some(
        (item) =>
          item.sourceRef === "phase-2-draft-1" && item.status === "active",
      ),
    ).toBe(true);
  });

  it("replaces a fast-path desk with the approved plan phases", () => {
    const store = StoreManager.create("execute-desk-fast");
    store.setSlice("planArtifact", plan);
    store.setSlice("taskList", {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "agent",
      purpose: "execution",
      title: "Fast path",
      items: [
        {
          id: "fast_change",
          title: "Change",
          status: "active",
          settleOn: "writes",
        },
        {
          id: "fast_verify",
          title: "Verify",
          status: "pending",
          settleOn: "verify",
        },
      ],
    });

    ensureExecuteDeskFromPlan({ store, route: "execute" });

    const taskList = store.getSlice<{
      items: Array<{ id: string; phaseId?: string }>;
    }>("taskList");
    expect(taskList?.items.some((item) => item.id === "fast_change")).toBe(
      false,
    );
    expect(taskList?.items[0]?.phaseId).toBe("phase-1");
  });

  it("does not materialize a desk outside execute", () => {
    const store = StoreManager.create("execute-desk-3");
    store.setSlice("planArtifact", plan);

    ensureExecuteDeskFromPlan({ store, route: "plan" });

    expect(store.getSlice("taskList")).toBeUndefined();
  });
});
