import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  collectObjectiveVerifyChecks,
  describeObjectiveFailure,
  evaluateObjectiveVerifyChecks,
} from "../../../helpers/verify/ObjectiveVerifyChecks";

describe("objective checks from plan steps", () => {
  it("does not demand removal of a read-only Verify step's targets", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-obj-verify-"));
    writeFileSync(join(root, "tsconfig.json"), "{}\n");
    writeFileSync(join(root, "package.json"), "{}\n");
    const checks = collectObjectiveVerifyChecks({
      message: "src/a.ts(1,1): error TS2304: Cannot find name 'x'.",
      planSteps: [
        {
          actionSummary:
            "Run the repo's declared build script, which is `tsc -p tsconfig.json --noEmit` over src/**/*.ts under strict mode. All 20 reported errors (TS2552, TS2304) must be gone.",
          targetRefs: ["tsconfig.json", "package.json"],
          write: [],
        },
      ],
    });
    expect(checks).toEqual([]);
    expect(evaluateObjectiveVerifyChecks({ checks, workspaceRoot: root }).ok).toBe(true);
  });

  it("ignores 'gone' wording that does not name the step's paths", () => {
    const checks = collectObjectiveVerifyChecks({
      planSteps: [
        {
          actionSummary: "Fix the type errors so every diagnostic is gone.",
          targetRefs: ["src/services/catalog.ts"],
          write: ["src/services/catalog.ts"],
        },
      ],
    });
    expect(checks).toEqual([]);
  });

  it("ignores identifier renames that name no owned path", () => {
    const checks = collectObjectiveVerifyChecks({
      planSteps: [
        {
          actionSummary: "Rename `product.title` to `product.name` in the catalog service.",
          targetRefs: ["src/services/catalog.ts"],
          write: ["src/services/catalog.ts"],
        },
      ],
    });
    expect(checks).toEqual([]);
  });

  it("keeps move and removal checks for paths the step owns", () => {
    const checks = collectObjectiveVerifyChecks({
      planSteps: [
        {
          actionSummary: "Move `src/lib/slug.ts` to `src/shared/slug.ts`.",
          targetRefs: ["src/lib/slug.ts", "src/shared/slug.ts"],
          write: ["src/lib/slug.ts", "src/shared/slug.ts"],
        },
        {
          actionSummary: "Delete the legacy `src/old/` folder.",
          targetRefs: ["src/old/"],
          write: ["src/old/"],
        },
      ],
    });
    expect(checks).toEqual(
      expect.arrayContaining([
        { kind: "path_gone", path: "src/lib/slug.ts" },
        { kind: "path_exists", path: "src/shared/slug.ts" },
        { kind: "path_gone", path: "src/old" },
      ]),
    );
  });

  it("names the failing paths in the failure message", () => {
    const failure = describeObjectiveFailure([
      { kind: "path_gone", path: "lib" },
      { kind: "path_exists", path: "src/shared/slug.ts" },
    ]);
    expect(failure.code).toBe("objective_verify_failed");
    expect(failure.message).toBe(
      "Objective check failed (still present but expected removed: `lib`; missing but expected: `src/shared/slug.ts`).",
    );
  });
});
