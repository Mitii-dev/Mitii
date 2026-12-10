import { describe, expect, it } from "vitest";

import { isPathDumpTitle } from "../../helpers/plan/IsPathDumpTitle";
import {
  extractObjectiveSliceTitles,
  isWeakSeededTaskList,
  seedExecutionTaskListFromObjective,
} from "../../helpers/plan/DeriveTaskListAfterPlan";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

describe("isPathDumpTitle", () => {
  it("rejects focus-meta and joined path dumps", () => {
    expect(isPathDumpTitle("`folders` and `folders/files`")).toBe(true);
    expect(isPathDumpTitle("`cases/`")).toBe(true);
    expect(isPathDumpTitle("packages/checks/src/suite.js")).toBe(true);
    expect(isPathDumpTitle("folders")).toBe(true);
  });

  it("keeps real work steppers", () => {
    expect(isPathDumpTitle("Desugar nested http.start")).toBe(false);
    expect(isPathDumpTitle("Delete tracked .DS_Store under cases/")).toBe(
      false,
    );
  });
});

describe("extractObjectiveSliceTitles path dumps", () => {
  it("does not seed Plan Continue from pinned-path explanation bullets", () => {
    const answer = `## What the pinned paths are

- **\`cases/\`** — a corpus of coding-agent exam cases.
- **\`folders\` and \`folders/files\`** — these are **not real workspace paths**.

## What’s left

1. Apply the \`.DS_Store\` cleanup and re-run \`case:validate\`.
`;
    const titles = extractObjectiveSliceTitles(answer);
    expect(titles).not.toContain("`folders` and `folders/files`");
    expect(titles.some((title) => /folders\/files/i.test(title))).toBe(false);
    const seeded = seedExecutionTaskListFromObjective(answer);
    expect(
      seeded.taskList?.items.some((item) =>
        /folders\/files/i.test(item.title),
      ),
    ).toBeFalsy();
  });

  it("marks path-dump-only desks as weak", () => {
    expect(
      isWeakSeededTaskList({
        schemaVersion: TASK_LIST_SCHEMA_VERSION,
        source: "agent",
        purpose: "execution",
        title: "Campaign checklist",
        items: [
          {
            id: "slice_1",
            title: "`folders` and `folders/files`",
            status: "active",
          },
        ],
      }),
    ).toBe(true);
  });
});
