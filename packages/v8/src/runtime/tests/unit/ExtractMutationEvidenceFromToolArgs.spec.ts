import { describe, expect, it } from "vitest";

import { extractChangedPathsFromToolArgs } from "../../helpers/task/ExtractChangedPathsFromToolArgs";
import { extractMutationEvidenceFromToolArgs } from "../../helpers/task/ExtractMutationEvidenceFromToolArgs";

describe("extractMutationEvidenceFromToolArgs", () => {
  it("emits move evidence for move_file from/to", () => {
    expect(
      extractMutationEvidenceFromToolArgs(
        {
          from: "cases/js/tasks/frontend/react/forms/todo-form",
          to: "cases/js/frontend/todo-form",
        },
        "move_file",
      ),
    ).toEqual([
      {
        kind: "move",
        from: "cases/js/tasks/frontend/react/forms/todo-form",
        to: "cases/js/frontend/todo-form",
      },
    ]);
  });

  it("emits write evidence for apply_patch paths", () => {
    expect(
      extractMutationEvidenceFromToolArgs(
        {
          patches: [
            { path: "packages/runner/src/loader.js", oldText: "a", newText: "b" },
          ],
        },
        "apply_patch",
      ),
    ).toEqual([{ kind: "write", path: "packages/runner/src/loader.js" }]);
  });

  it("emits delete evidence for delete tools", () => {
    expect(
      extractMutationEvidenceFromToolArgs(
        { path: "cases/js/tasks/frontend", recursive: true },
        "delete_directory",
      ),
    ).toEqual([{ kind: "delete", path: "cases/js/tasks/frontend" }]);
  });

  it("keeps flat path extraction for move from/to", () => {
    expect(
      extractChangedPathsFromToolArgs(
        {
          from: "cases/legacy/a",
          to: "cases/js/a",
        },
        "move_file",
      ),
    ).toEqual(["cases/legacy/a", "cases/js/a"]);
  });
});
