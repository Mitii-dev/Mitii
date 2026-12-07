import { describe, expect, it } from "vitest";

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
});
