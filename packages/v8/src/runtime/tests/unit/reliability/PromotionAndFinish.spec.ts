import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { acceptReviseTaskSize } from "../../../helpers/reliability/AcceptReviseTaskSize";
import { evaluatePromotionTripwires } from "../../../helpers/reliability/PromotionTripwires";
import { initialTaskSize } from "../../../helpers/reliability/RunReliability";
import { seedFastPathDesk, fastPathVerifyPending } from "../../../helpers/plan/SeedFastPathDesk";
import {
  collectObjectiveVerifyChecks,
  evaluateObjectiveVerifyChecks,
  settleEmptyGonePaths,
} from "../../../helpers/verify/ObjectiveVerifyChecks";
import { applyTaskSizeExecuteBudget } from "../../../../modules/window-budget";
import { evaluatePhaseOutcome, phaseOutcomeClaimSchema } from "../../../../modules/task-list";
import { isUserGoalComplete } from "../../../helpers/verify/IsUserGoalComplete";

describe("promotion and finish reliability", () => {
  it("refuses a downsize and unread evidence paths", () => {
    const size = initialTaskSize({ taskBand: "medium", officerSetBand: true });
    expect(
      acceptReviseTaskSize({
        claim: { newSize: "medium", reason: "same", evidencePaths: ["src/a.ts"] },
        taskSize: size,
        knownPaths: ["src/a.ts"],
        writeCapable: true,
      }).reasonCode,
    ).toBe("revise_task_size_downsize_refused");
    expect(
      acceptReviseTaskSize({
        claim: { newSize: "large", reason: "grew", evidencePaths: ["src/missing.ts"] },
        taskSize: size,
        knownPaths: [],
        writeCapable: true,
      }).reasonCode,
    ).toBe("revise_task_size_unread_paths");
  });

  it("accepts an upsize when evidence paths were read", () => {
    const size = initialTaskSize({ taskBand: "small", officerSetBand: true });
    const accepted = acceptReviseTaskSize({
      claim: { newSize: "medium", reason: "more files", evidencePaths: ["src/a.ts"] },
      taskSize: size,
      knownPaths: ["src/a.ts"],
      writeCapable: true,
    });
    expect(accepted.ok).toBe(true);
    expect(accepted.requested?.band).toBe("medium");
  });

  it("fires a tripwire without the size tool", () => {
    expect(
      evaluatePromotionTripwires({
        planningDepth: "none",
        distinctFilesEdited: 4,
        verifyCommandFailures: 0,
        verifyErrorCounts: [],
        modelCalls: 1,
        fastPathSoftCap: 64,
        contextTokens: 0,
        contextWindowTokens: 80_000,
        finishAttemptedWithFailedVerify: false,
      }).reason,
    ).toBe("tripwire_files_edited");
  });

  it("seeds a Change then Verify desk and blocks finish until Verify settles", () => {
    const seeded = seedFastPathDesk({
      planningDepth: "none",
      route: "execute",
      catalog: { projects: [{ scripts: { test: "node --test" } }] },
    });
    expect(seeded.taskList?.items.map((item) => item.title)).toEqual([
      "Change",
      "Verify",
    ]);
    expect(seeded.taskList?.items[1]?.doneWhen).toBe("run the declared test command");
    expect(seeded.taskList?.items[1]?.verify).toBeUndefined();
    expect(fastPathVerifyPending(seeded.taskList)).toBe(true);
  });

  it("lets the seeded Verify row settle on the test run the agent names", () => {
    const seeded = seedFastPathDesk({
      planningDepth: "none",
      route: "execute",
      catalog: { projects: [{ scripts: { test: "node --test test/*.test.js" } }] },
    });
    const verifyRow = { ...seeded.taskList!.items[1]!, status: "active" as const };
    const judge = (verifiedBy: string, exitCode: number) =>
      evaluatePhaseOutcome({
        item: verifyRow,
        claim: phaseOutcomeClaimSchema.parse({ outcome: "complete", summary: "tests pass", verifiedBy }),
        mutations: [],
        readPaths: [],
        commandRuns: [{ commandLine: "npm test", exitCode }],
      });
    expect(judge("npm test", 0).accepted).toBe(true);
    expect(judge("npm test", 1).reasonCode).toBe("outcome_rejected_verify_missing");
    expect(judge("pnpm test", 0).reasonCode).toBe("outcome_rejected_verify_missing");
  });

  it("seeds only Change when the catalog declares no verify command", () => {
    for (const catalog of [undefined, { projects: [{ scripts: { dev: "vite" } }] }]) {
      const seeded = seedFastPathDesk({
        planningDepth: "none",
        route: "execute",
        catalog,
      });
      expect(seeded.taskList?.items.map((item) => item.title)).toEqual(["Change"]);
      expect(seeded.reasonCodes).toContain("fast_path_verify_none_declared");
      expect(fastPathVerifyPending(seeded.taskList)).toBe(false);
    }
  });

  it("skips fast-path seeding when an approved plan is already on the store", () => {
    const seeded = seedFastPathDesk({
      planningDepth: "none",
      route: "execute",
      planArtifact: { objective: "Centralize run profiles" },
    });
    expect(seeded.taskList).toBeUndefined();
    expect(seeded.reasonCodes).toContain("fast_path_desk_skipped_approved_plan");
  });

  it("gives large execute more room than small", () => {
    const base = {
      maxModelCalls: 64,
      hardMaxModelCalls: 192,
      maxToolCalls: 128,
      hardMaxToolCalls: 384,
    };
    expect(applyTaskSizeExecuteBudget(base, "large").maxModelCalls).toBeGreaterThan(
      applyTaskSizeExecuteBudget(base, "small").maxModelCalls,
    );
  });

  it("fails objective checks while a removed path still exists", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-obj-"));
    writeFileSync(join(root, "lib.ts"), "export {}\n");
    const checks = collectObjectiveVerifyChecks({
      message: "Remove leftover `lib.ts` after the move.",
    });
    const evaluated = evaluateObjectiveVerifyChecks({
      checks,
      workspaceRoot: root,
    });
    expect(evaluated.ok).toBe(false);
    expect(
      isUserGoalComplete({
        verification: {
          status: "verified_success",
          checks: [],
          diagnostics: [],
          reasonCodes: [],
        } as never,
        objectiveChecksOk: false,
      }),
    ).toBe(false);
  });

  it("fails a restructure while leftover folders remain and ignores restore targets", () => {
    const root = mkdtempSync(join(tmpdir(), "mitii-restructure-"));
    mkdirSync(join(root, "helpers"));
    writeFileSync(join(root, "helpers", "slug.ts"), "export {}\n");
    writeFileSync(join(root, "tsconfig.json"), "{}\n");
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src", "index.ts"), "export {}\n");
    const message = [
      "Restructure this TypeScript library to the folder tree below.",
      "- After the files move, restore `tsconfig.json` so `rootDir` is `src`.",
      "- Remove the empty `lib/` and `helpers/` folders.",
      "```text",
      "src/index.ts",
      "src/shared/slug.ts",
      "```",
    ].join("\n");
    const checks = collectObjectiveVerifyChecks({ message });
    expect(checks).toEqual(
      expect.arrayContaining([
        { kind: "path_gone", path: "helpers" },
        { kind: "path_gone", path: "lib" },
        { kind: "path_exists", path: "src/shared/slug.ts" },
      ]),
    );
    expect(checks.some((check) => check.path === "tsconfig.json" && check.kind === "path_gone")).toBe(
      false,
    );
    const evaluated = evaluateObjectiveVerifyChecks({
      checks,
      workspaceRoot: root,
    });
    expect(evaluated.ok).toBe(false);
    expect(evaluated.failed.map((check) => check.path)).toEqual(
      expect.arrayContaining(["helpers", "src/shared/slug.ts"]),
    );
    expect(
      evaluateObjectiveVerifyChecks({ checks, workspaceRoot: undefined }).ok,
    ).toBe(false);
    expect(settleEmptyGonePaths({ checks, workspaceRoot: root })).toEqual([]);
    rmSync(join(root, "helpers", "slug.ts"));
    expect(settleEmptyGonePaths({ checks, workspaceRoot: root })).toEqual([
      "helpers",
    ]);
    expect(
      evaluateObjectiveVerifyChecks({ checks, workspaceRoot: root }).failed.map(
        (check) => check.path,
      ),
    ).toEqual(["src/shared/slug.ts"]);
  });
});
