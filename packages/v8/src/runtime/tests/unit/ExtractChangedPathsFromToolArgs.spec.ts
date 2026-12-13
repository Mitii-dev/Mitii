import { describe, expect, it } from "vitest";

import { extractChangedPathsFromToolArgs } from "../../helpers/task/ExtractChangedPathsFromToolArgs";

describe("extractChangedPathsFromToolArgs", () => {
  it("includes move_file from and to paths", () => {
    expect(
      extractChangedPathsFromToolArgs({
        from: "cases/legacy/js/tasks/backend/nest/auth/roles-guard",
        to: "cases/js/tasks/backend/nest/auth/roles-guard",
      }),
    ).toEqual([
      "cases/legacy/js/tasks/backend/nest/auth/roles-guard",
      "cases/js/tasks/backend/nest/auth/roles-guard",
    ]);
  });

  it("keeps patch paths", () => {
    expect(
      extractChangedPathsFromToolArgs({
        patches: [{ path: "packages/runner/src/loader.js", oldText: "a", newText: "b" }],
      }),
    ).toEqual(["packages/runner/src/loader.js"]);
  });
});
