import { describe, expect, it } from "vitest";

import type { TaskList } from "../../../modules/task-list";
import {
  buildBriefcase,
  packTurn,
} from "../../helpers/store";
import {
  applyTaskSettleToStore,
  formatTaskListForBriefcase,
  updateTaskListOnSettle,
} from "../../helpers/task";
import {
  classifyChangedPaths,
  selectPolicyForChangedPaths,
  selectVerificationPolicy,
} from "../../helpers/verify";
import {
  POLICY_GATE_OWNER_MAP,
  resolvePolicyGateOwner,
} from "../../helpers/gates";
import { StoreManager } from "../../helpers/store";
import { buildFullContextBundle } from "../../helpers/enrich";

function sampleList(): TaskList {
  return {
    schemaVersion: 1,
    source: "plan",
    items: [
      {
        id: "t1",
        title: "Patch login",
        status: "active",
        write: ["src/auth/Login.ts"],
      },
      {
        id: "t2",
        title: "Add test",
        status: "pending",
        write: ["src/auth/Login.test.ts"],
      },
    ],
  };
}

describe("S11-BRIEF / S11-TASK / S12-SELECT / S10-POLICY-MAP", () => {
  it("formatTaskListForBriefcase attaches prompt + working set", () => {
    const fmt = formatTaskListForBriefcase(sampleList());
    expect(fmt.promptBlock).toContain("<task_brief");
    expect(fmt.promptBlock).toContain("Patch login");
    expect(fmt.promptBlock).not.toContain("<task_list");
    expect(fmt.workingSet).toContain("working_set");
    expect(fmt.reasonCodes).toContain("briefcase_task_list_attached");
  });

  it("packTurn / buildBriefcase put TaskList in volatile slot", () => {
    const bundle = buildFullContextBundle({
      route: "execute",
      grantProfile: "write",
      projectRulesText: "use pnpm",
      skillInstructions: ["skill:a"],
      taskListPresent: true,
    });
    const packed = packTurn({
      messages: [{ role: "user", content: "go" }],
      grant: { allowedTools: ["apply_patch"] },
      contextBundle: bundle,
      taskList: sampleList(),
    });
    const volatile = packed.briefcaseSlots?.volatile.join("\n") ?? "";
    expect(volatile).toContain("t1:");
    expect(volatile).not.toBe("taskList: present");

    const brief = buildBriefcase({
      message: "go",
      grant: { allowedTools: ["read_file"] },
      contextBundle: bundle,
      taskList: sampleList(),
    });
    expect(brief.reasonCodes).toContain("briefcase_built");
    expect(brief.reasonCodes).toContain("briefcase_task_list_attached");
  });

  it("updateTaskListOnSettle advances when write paths match", () => {
    const result = updateTaskListOnSettle({
      taskList: sampleList(),
      changedPaths: ["src/auth/Login.ts"],
    });
    expect(result.advanced).toBe(true);
    expect(result.taskList.items[0]?.status).toBe("done");
    expect(result.taskList.items[1]?.status).toBe("active");
    expect(result.handoffs.length).toBe(1);
  });

  it("settles the active verification row when a check command passes", () => {
    const store = StoreManager.create("settle-verify");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "phase-verify-draft-1",
          title: "Phase 1 — Verify loader contract loader.test.js",
          status: "active",
          sourceRef: "phase-verify-draft-1",
          phaseId: "phase-1",
          write: ["packages/runner/test/loader.test.js"],
          settleOn: "verify",
          verify: "node --test packages/runner/test/loader.test.js",
        },
        {
          id: "phase-2-catalog",
          title: "Add catalog path metadata index.js",
          status: "pending",
          sourceRef: "phase-2-catalog",
          phaseId: "phase-2",
          write: ["packages/catalog/src/index.js"],
        },
      ],
    });
    const codes = applyTaskSettleToStore({
      store,
      args: { argv: ["node", "--test", "packages/runner/test/loader.test.js"] },
      effect: "external",
      status: "succeeded",
      toolId: "run_command",
      output: { exitCode: 0, argv: ["node", "--test", "packages/runner/test/loader.test.js"] },
    });
    expect(codes).toContain("task_settle_advanced");
    const list = store.getSlice<TaskList>("taskList");
    expect(list?.items.find((item) => item.id === "phase-verify-draft-1")?.status).toBe(
      "done",
    );
    expect(store.getSlice<string[]>("completedPlanStepIds")).toContain(
      "phase-verify-draft-1",
    );
  });

  it("auto-settles a verify row when the recorded exit matches the declared expectedExit", () => {
    const store = StoreManager.create("settle-verify-expected-exit");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "phase-verify-draft-1",
          title: "Confirm the failing baseline",
          status: "active",
          sourceRef: "phase-verify-draft-1",
          settleOn: "verify",
          verify: "pnpm test",
          expectedExit: 1,
        },
      ],
    });
    const codes = applyTaskSettleToStore({
      store,
      args: { argv: ["pnpm", "test"] },
      effect: "external",
      status: "succeeded",
      toolId: "run_command",
      output: { exitCode: 1, argv: ["pnpm", "test"], stdout: "1 failed\n" },
    });
    expect(codes).toContain("task_settle_advanced");
    expect(store.getSlice<TaskList>("taskList")?.items[0]?.status).toBe("done");
  });

  it("keeps a verify row open when the passing command is not the declared one", () => {
    const store = StoreManager.create("settle-verify-suite");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "phase-verify-draft-2",
          title: "Run the repository test suite loader.test.js",
          status: "active",
          sourceRef: "phase-verify-draft-2",
          phaseId: "phase-verify",
          write: ["packages/runner/test/loader.test.js"],
          settleOn: "verify",
          verify: "pnpm test exits 0 and the loader path assertions pass",
        },
      ],
    });
    const codes = applyTaskSettleToStore({
      store,
      args: { argv: ["pnpm", "run", "test"] },
      effect: "external",
      status: "succeeded",
      toolId: "run_readonly_command",
      output: { exitCode: 0, argv: ["pnpm", "run", "test"] },
    });
    expect(codes).not.toContain("task_settle_advanced");
    expect(store.getSlice<TaskList>("taskList")?.items[0]?.status).toBe("active");
    // The run is still recorded so `record_phase_outcome` can cite it.
    expect(
      store.getSlice<{ commands?: Array<{ commandLine: string; exitCode: number }> }>(
        "activeTaskEvidence",
      )?.commands,
    ).toEqual([{ commandLine: "pnpm run test", exitCode: 0 }]);
  });

  it("applyTaskSettleToStore persists after mutate", () => {
    const store = StoreManager.create("settle-1");
    store.setSlice("taskList", sampleList());
    const codes = applyTaskSettleToStore({
      store,
      args: { path: "src/auth/Login.ts" },
      effect: "mutate",
      status: "succeeded",
    });
    expect(codes).toContain("task_settle_advanced");
    const list = store.getSlice<TaskList>("taskList");
    expect(list?.items[0]?.status).toBe("done");
    applyTaskSettleToStore({
      store,
      args: { path: "src/auth/Login.ts" },
      effect: "read",
      status: "succeeded",
    });
    expect(
      store.getSlice<{ read?: string[] }>("activeTaskEvidence")?.read,
    ).toContain("src/auth/Login.ts");
  });

  it("change-class select table classifies docs vs logic", () => {
    expect(classifyChangedPaths(["README.md", "docs/a.md"])).toBe("docs");
    expect(classifyChangedPaths(["src/foo.ts"])).toBe("logic");
    expect(selectPolicyForChangedPaths(["README.md"]).skipTests).toBe(true);
    expect(selectPolicyForChangedPaths(["src/foo.ts"]).skipTests).toBe(false);
  });

  it("selectVerificationPolicy uses change-class preferred checks", () => {
    const docs = selectVerificationPolicy({
      runId: "v1",
      verification: { required: true },
      changedPaths: ["README.md"],
    });
    expect(docs.skip).toBe(false);
    expect(docs.request?.checks).not.toContain("tests");
    expect(docs.reasonCodes).toContain("verify_select_docs_skip_tests");
    expect(docs.reasonCodes).toContain("verify_change_class_docs");

    const logic = selectVerificationPolicy({
      runId: "v2",
      verification: { required: true },
      changedPaths: ["src/service.ts"],
    });
    expect(logic.request?.checks).toContain("tests");
    expect(logic.reasonCodes).toContain("verify_select_logic_tests");
  });

  it("POLICY_GATE_OWNER_MAP covers §10.3.2 concerns", () => {
    expect(POLICY_GATE_OWNER_MAP.length).toBeGreaterThanOrEqual(8);
    expect(resolvePolicyGateOwner("blast_radius")?.owner).toContain(
      "blast-radius",
    );
    expect(
      resolvePolicyGateOwner("verification_regression")?.escalateKinds,
    ).toContain("continue_required");
  });
});
