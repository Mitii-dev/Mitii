import { describe, expect, it } from "vitest";

import {
  clearOrRestoreAfterVerifyPass,
  isVerifyRepairDesk,
  sealVerifyRepairDesk,
  shouldSealVerifyRepairDesk,
  updateVerifyRepairDeskOnFail,
  REPAIR_FIX_ID,
  REPAIR_REVERIFY_ID,
  VERIFY_REPAIR_DESK_TITLE,
} from "../../helpers/task/SealVerifyRepairDesk";
import { TASK_LIST_SCHEMA_VERSION } from "../../../modules/task-list";

describe("sealVerifyRepairDesk", () => {
  it("seals a 2-slice Fix → Re-verify desk from the failure record", () => {
    const desk = sealVerifyRepairDesk({
      failureNote:
        "Failed via `node --test packages/checks/test/suite-lifecycle.test.js` (exit 1)",
      failedCommand: "node --test packages/checks/test/suite-lifecycle.test.js",
      hint: "AssertionError: expected true",
      changedFiles: ["packages/checks/src/suite.js"],
    });

    expect(desk.title).toBe(VERIFY_REPAIR_DESK_TITLE);
    expect(desk.purpose).toBe("execution");
    expect(desk.items).toHaveLength(2);
    expect(desk.items[0]).toMatchObject({
      id: REPAIR_FIX_ID,
      status: "active",
    });
    expect(desk.items[0]!.title).toMatch(/Verification failed/);
    expect(desk.items[0]!.title).toContain("suite-lifecycle.test.js");
    expect(desk.items[0]!.write).toEqual(["packages/checks/src/suite.js"]);
    expect(desk.items[0]!.detail).toContain("node --test");
    expect(desk.items[1]).toMatchObject({
      id: REPAIR_REVERIFY_ID,
      status: "pending",
      title: "Re-run verification",
    });
    expect(desk.items[1]!.detail).toContain("suite-lifecycle.test.js");
    expect(isVerifyRepairDesk(desk)).toBe(true);
  });

  it("shouldSealVerifyRepairDesk prefers agent pass over runner fail", () => {
    expect(
      shouldSealVerifyRepairDesk({
        agentEvidence: {
          note: "Passed via `node --test a.js`",
          outcome: "passed",
          command: "node --test a.js",
          exitCode: 0,
          scope: "selective",
        },
        runnerStatus: "failed",
      }),
    ).toBe(false);
    expect(
      shouldSealVerifyRepairDesk({
        runnerStatus: "repair_requested",
      }),
    ).toBe(false);
    expect(
      shouldSealVerifyRepairDesk({
        agentEvidence: {
          note: "Passed via `pnpm case:validate`",
          outcome: "passed",
          command: "pnpm case:validate",
          exitCode: 0,
          scope: "broad",
        },
        runnerStatus: "repair_requested",
      }),
    ).toBe(false);
    expect(
      shouldSealVerifyRepairDesk({
        agentEvidence: {
          note: "Failed via `node --test a.js` (exit 1)",
          outcome: "failed",
          command: "node --test a.js",
          exitCode: 1,
          scope: "selective",
        },
      }),
    ).toBe(true);
    expect(
      shouldSealVerifyRepairDesk({ runnerStatus: "failed" }),
    ).toBe(true);
  });

  it("shouldSealVerifyRepairDesk skips sandbox could_not_run and infra noise", () => {
    expect(
      shouldSealVerifyRepairDesk({
        agentEvidence: {
          note: "Could not run `node --test a.js`",
          outcome: "could_not_run",
          command: "node --test a.js",
          scope: "selective",
        },
        runnerStatus: "failed",
      }),
    ).toBe(false);
    expect(
      shouldSealVerifyRepairDesk({
        agentEvidence: {
          note: "Ran `node --test a.js` (exit code unknown)",
          outcome: "ran_unknown",
          command: "node --test a.js",
          scope: "selective",
        },
        runnerStatus: "failed",
      }),
    ).toBe(false);
    expect(
      shouldSealVerifyRepairDesk({
        agentEvidence: {
          note: "Failed via `node --test a.js` (exit 1: listen EPERM 127.0.0.1)",
          outcome: "failed",
          command: "node --test a.js",
          exitCode: 1,
          hint: "listen EPERM 127.0.0.1",
          scope: "selective",
        },
      }),
    ).toBe(false);
    expect(
      shouldSealVerifyRepairDesk({
        runnerStatus: "failed",
        runnerReasonCodes: ["verification_unavailable"],
      }),
    ).toBe(false);
    expect(
      shouldSealVerifyRepairDesk({ runnerStatus: "unavailable" }),
    ).toBe(false);
  });

  it("updateVerifyRepairDeskOnFail advances Fix when edits landed", () => {
    const sealed = sealVerifyRepairDesk({
      failureNote: "Failed via `node --test a.js` (exit 1)",
      failedCommand: "node --test a.js",
    });
    const updated = updateVerifyRepairDeskOnFail({
      current: sealed,
      failureNote: "Failed via `npm test` (exit 1)",
      failedCommand: "npm test",
      editsLanded: true,
      changedFiles: ["packages/checks/src/builtins/http-check.js"],
    });
    expect(updated.items[0]).toMatchObject({
      id: REPAIR_FIX_ID,
      status: "done",
    });
    expect(updated.items[1]).toMatchObject({
      id: REPAIR_REVERIFY_ID,
      status: "active",
    });
    expect(updated.items[1]!.detail).toContain("npm test");
    expect(updated.items[0]!.write).toContain(
      "packages/checks/src/builtins/http-check.js",
    );
  });

  it("updateVerifyRepairDeskOnFail keeps Fix active when no edits", () => {
    const sealed = sealVerifyRepairDesk({
      failureNote: "Failed via `node --test a.js` (exit 1)",
      failedCommand: "node --test a.js",
    });
    const updated = updateVerifyRepairDeskOnFail({
      current: sealed,
      failureNote: "Failed via `node --test b.js` (exit 1)",
      failedCommand: "node --test b.js",
      editsLanded: false,
    });
    expect(updated.items[0]?.status).toBe("active");
    expect(updated.items[0]?.title).toContain("b.js");
    expect(updated.items[1]?.status).toBe("pending");
  });

  it("restores prior campaign after verify pass", () => {
    const repair = sealVerifyRepairDesk({
      failureNote: "Failed via `pnpm test` (exit 1)",
      failedCommand: "pnpm test",
    });
    const prior = {
      schemaVersion: TASK_LIST_SCHEMA_VERSION,
      source: "plan" as const,
      purpose: "execution" as const,
      items: [
        { id: "s2", title: "Next feature slice", status: "pending" as const },
      ],
    };
    const result = clearOrRestoreAfterVerifyPass({
      current: repair,
      prior,
    });
    expect(result.restored).toBe(true);
    expect(result.taskList).toEqual(prior);
    expect(result.reasonCodes).toContain("tasklist_restored_after_verify_pass");
  });

  it("clears repair desk with no open items when verify passes without prior", () => {
    const repair = sealVerifyRepairDesk({
      failureNote: "Failed via `node --test a.js` (exit 1)",
      failedCommand: "node --test a.js",
    });
    const result = clearOrRestoreAfterVerifyPass({ current: repair });
    expect(result.restored).toBe(false);
    expect(result.taskList?.items).toEqual([]);
    expect(result.reasonCodes).toContain(
      "tasklist_repair_cleared_after_verify_pass",
    );
  });
});
