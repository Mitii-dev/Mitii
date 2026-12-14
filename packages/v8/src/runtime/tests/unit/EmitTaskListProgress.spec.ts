import { describe, expect, it } from "vitest";

import { runEventSchema } from "../../contracts/host";
import { emitTaskListProgress } from "../../helpers/events/EmitTaskListProgress";
import type { RunEvent } from "../../contracts/host";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

describe("emitTaskListProgress", () => {
  it("publishes host phase evidence on task_list_updated", () => {
    const events: RunEvent[] = [];
    const slices = new Map<string, unknown>([
      [
        "taskList",
        {
          schemaVersion: TASK_LIST_SCHEMA_VERSION,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "change-1",
              title: "Patch login",
              status: "active",
              phaseId: "phase-change",
              sourceRef: "step-change",
            },
          ],
        },
      ],
      [
        "campaignState",
        {
          planId: "plan-1",
          objective: "Patch login",
          phaseIds: ["phase-change", "phase-verify"],
          activePhaseId: "phase-change",
          activePhaseName: "Change",
          completedPhaseIds: [],
          deskOpen: true,
        },
      ],
      [
        "planArtifact",
        {
          phases: [
            { id: "phase-change", name: "Change" },
            { id: "phase-verify", name: "Verify" },
          ],
        },
      ],
      ["phaseStatus", "running"],
    ]);

    emitTaskListProgress({
      sink: { push: (event) => events.push(event) },
      runId: "run-live-1",
      store: {
        getSlice: <T>(key: string) => slices.get(key) as T | undefined,
      },
    });

    expect(events).toHaveLength(1);
    expect(() => runEventSchema.parse(events[0])).not.toThrow();
    expect(events[0]).toMatchObject({
      type: "task_list_updated",
      activePhaseId: "phase-change",
      completedPhaseIds: [],
      phaseStatus: "running",
    });
    expect(events[0]?.type === "task_list_updated" ? events[0].phases : []).toEqual(
      [
        { id: "phase-change", name: "Change", status: "active" },
        { id: "phase-verify", name: "Verify", status: "pending" },
      ],
    );
  });

  it("publishes paused phase status when allocation pauses", () => {
    const events: RunEvent[] = [];
    const slices = new Map<string, unknown>([
      [
        "taskList",
        {
          schemaVersion: TASK_LIST_SCHEMA_VERSION,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "change-1",
              title: "Patch login",
              status: "active",
              phaseId: "phase-change",
            },
          ],
        },
      ],
      [
        "campaignState",
        {
          activePhaseId: "phase-change",
          completedPhaseIds: [],
          deskOpen: true,
        },
      ],
      [
        "planArtifact",
        {
          phases: [{ id: "phase-change", name: "Change" }],
        },
      ],
      ["phaseStatus", "paused"],
      ["phaseAllocation", { status: "paused", phaseId: "phase-change" }],
    ]);

    emitTaskListProgress({
      sink: { push: (event) => events.push(event) },
      runId: "run-live-2",
      store: {
        getSlice: <T>(key: string) => slices.get(key) as T | undefined,
      },
    });

    expect(events[0]).toMatchObject({
      type: "task_list_updated",
      phaseStatus: "paused",
    });
    expect(
      events[0]?.type === "task_list_updated" ? events[0].phases?.[0]?.status : undefined,
    ).toBe("paused");
  });
});
