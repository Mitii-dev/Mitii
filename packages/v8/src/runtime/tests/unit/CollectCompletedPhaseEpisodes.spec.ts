import { describe, expect, it } from "vitest";

import { collectCompletedPhaseEpisodes } from "../../helpers/memory/CollectCompletedPhaseEpisodes";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

describe("collectCompletedPhaseEpisodes", () => {
  it("collects a finished phase with files and outcomes", () => {
    const slices = new Map<string, unknown>([
      [
        "campaignState",
        {
          objective: "Move layout",
          activePhaseId: "phase-verify",
          completedPhaseIds: ["phase-change"],
          deskOpen: true,
        },
      ],
      [
        "planArtifact",
        {
          phases: [
            {
              id: "phase-change",
              steps: [{ verification: "pnpm test" }],
            },
            { id: "phase-verify", steps: [] },
          ],
        },
      ],
      [
        "taskList",
        {
          schemaVersion: TASK_LIST_SCHEMA_VERSION,
          source: "plan",
          purpose: "execution",
          items: [
            {
              id: "change-1",
              title: "Move layout",
              status: "done",
              phaseId: "phase-change",
              write: ["cases/layout.ts"],
            },
            {
              id: "verify-1",
              title: "Run checks",
              status: "active",
              phaseId: "phase-verify",
            },
          ],
        },
      ],
      [
        "taskHandoffs",
        [
          {
            schemaVersion: 1,
            fromTaskId: "change-1",
            doneSummary: "Layout moved",
            artifactsWritten: ["cases/layout.ts"],
            evidenceRefs: [],
            blockersRemaining: [],
            nextMustRead: [],
            assumptions: [],
          },
        ],
      ],
      ["phaseStatus", "running"],
    ]);

    const episodes = collectCompletedPhaseEpisodes({
      getSlice: <T>(key: string) => slices.get(key) as T | undefined,
    });
    expect(episodes).toEqual([
      {
        phaseId: "phase-change",
        files: ["cases/layout.ts"],
        outcomes: ["Layout moved", "cases/layout.ts"],
        commands: ["pnpm test"],
      },
    ]);
  });
});
