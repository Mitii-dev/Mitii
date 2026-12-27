import { describe, expect, it } from "vitest";

import type { TaskList } from "../../../modules/task-list";
import {
  MAX_OPEN_TASK_REMINDERS,
  openTaskReminderMessage,
  recordOpenTaskReminder,
  shouldRemindOpenTask,
} from "../../helpers/campaign/OpenTaskReminder";
import {
  PHASE_BLOCKER_SLICE,
  recordPhaseOutcome,
} from "../../helpers/campaign/RecordPhaseOutcome";
import { StoreManager } from "../../helpers/store";
import { applyTaskSettleToStore } from "../../helpers/task";
import { classifyToolEffect, needsMutationApproval } from "../../tools";
import { PHASE_OUTCOME_TOOL_DEFINITION } from "../../tools/PhaseOutcomeTool";

function desk(): TaskList {
  return {
    schemaVersion: 1,
    source: "plan",
    purpose: "execution",
    items: [
      {
        id: "phase-5",
        title: "Retire legacy roots",
        status: "active",
        settleOn: "writes",
        write: ["cases/node/old", "cases/node/gone", "src/cli.js"],
      },
      {
        id: "phase-6",
        title: "Verify",
        status: "pending",
        settleOn: "verify",
        verify: "pnpm test",
      },
    ],
  };
}

function storeWithDesk() {
  const store = StoreManager.create("phase-outcome");
  store.setSlice("taskList", desk());
  return store;
}

const statusOf = (store: ReturnType<typeof storeWithDesk>, id: string) =>
  store.getSlice<TaskList>("taskList")?.items.find((item) => item.id === id)
    ?.status;

describe("recordPhaseOutcome", () => {
  it("rejects malformed arguments with issues and an example", () => {
    const store = storeWithDesk();
    const result = recordPhaseOutcome({ store, args: { outcome: "complete" } });
    expect(result).toMatchObject({ ok: false, reasonCode: "invalid_arguments" });
    const body = JSON.parse(result.content) as { example?: string; issues?: string[] };
    expect(body.example).toContain("outcome");
    expect(body.issues?.length).toBeGreaterThan(0);
    expect(statusOf(store, "phase-5")).toBe("active");
  });

  it("tells the model an accepted phase is bookkeeping, not something to announce", () => {
    const store = storeWithDesk();
    const result = recordPhaseOutcome({
      store,
      args: {
        outcome: "complete",
        summary: "nothing needed",
        unchanged: [
          { path: "cases/node/old", reason: "already retired" },
          { path: "cases/node/gone", reason: "already retired" },
          { path: "src/cli.js", reason: "already retired" },
        ],
      },
    });
    // Unread paths are rejected first; read them, then accept.
    expect(result.ok).toBe(false);
    for (const path of ["cases/node/old", "cases/node/gone", "src/cli.js"]) {
      applyTaskSettleToStore({
        store,
        args: { path },
        toolId: "read_file",
        effect: "read",
        status: "succeeded",
      });
    }
    const accepted = recordPhaseOutcome({
      store,
      args: {
        outcome: "complete",
        summary: "nothing needed",
        unchanged: [
          { path: "cases/node/old", reason: "already retired" },
          { path: "cases/node/gone", reason: "already retired" },
          { path: "src/cli.js", reason: "already retired" },
        ],
      },
    });
    expect(accepted.ok).toBe(true);
    const body = JSON.parse(accepted.content) as { next?: string; nextPhase?: string };
    expect(body.nextPhase).toBe("Verify");
    expect(body.next).toMatch(/do not announce/i);
  });

  it("does not advance on a bare complete claim and names the open targets", () => {
    const store = storeWithDesk();
    applyTaskSettleToStore({
      store,
      args: { path: "src/cli.js", patches: [{ path: "src/cli.js" }] },
      effect: "mutate",
      status: "succeeded",
      toolId: "apply_patch",
    });
    const result = recordPhaseOutcome({
      store,
      args: { outcome: "complete", summary: "all done" },
    });
    expect(result).toMatchObject({
      ok: false,
      reasonCode: "outcome_rejected_writes_open",
      settled: false,
    });
    expect(JSON.parse(result.content).remainingPaths).toEqual([
      "cases/node/old",
      "cases/node/gone",
    ]);
    expect(statusOf(store, "phase-5")).toBe("active");
  });

  it("settles when targets needing no edit were inspected and are declared", () => {
    const store = storeWithDesk();
    applyTaskSettleToStore({
      store,
      args: { path: "src/cli.js", patches: [{ path: "src/cli.js" }] },
      effect: "mutate",
      status: "succeeded",
      toolId: "apply_patch",
    });
    applyTaskSettleToStore({
      store,
      args: { path: "cases/node" },
      effect: "read",
      status: "succeeded",
      toolId: "list_directory",
    });
    const result = recordPhaseOutcome({
      store,
      args: {
        outcome: "complete",
        summary: "cli updated; legacy dirs already gone",
        unchanged: [
          { path: "cases/node/old", reason: "removed in an earlier phase" },
          { path: "cases/node/gone", reason: "removed in an earlier phase" },
        ],
      },
    });
    expect(result).toMatchObject({ ok: true, settled: true });
    expect(statusOf(store, "phase-5")).toBe("done");
    expect(statusOf(store, "phase-6")).toBe("active");
    expect(store.getSlice<string[]>("completedPlanStepIds")).toContain(
      "phase-5",
    );
    const notes = store.getSlice<Array<{ doneSummary?: string }>>("taskHandoffs");
    expect(JSON.stringify(notes)).toContain("removed in an earlier phase");
  });

  it("counts a failed read of a removed path as inspection of that path", () => {
    const store = storeWithDesk();
    applyTaskSettleToStore({
      store,
      args: { path: "src/cli.js", patches: [{ path: "src/cli.js" }] },
      effect: "mutate",
      status: "succeeded",
      toolId: "apply_patch",
    });
    for (const path of ["cases/node/old", "cases/node/gone"]) {
      applyTaskSettleToStore({
        store,
        args: { path },
        effect: "read",
        status: "failed",
        toolId: "read_file",
        output: {
          issues: [`Path does not exist or cannot be resolved: "${path}".`],
        },
      });
    }
    const result = recordPhaseOutcome({
      store,
      args: {
        outcome: "complete",
        summary: "legacy paths already removed",
        unchanged: [
          { path: "cases/node/old", reason: "already removed" },
          { path: "cases/node/gone", reason: "already removed" },
        ],
      },
    });
    expect(result).toMatchObject({ ok: true, settled: true });
    expect(statusOf(store, "phase-5")).toBe("done");
  });

  it("does not treat an unrelated failed read as inspection of a missing path", () => {
    const store = storeWithDesk();
    applyTaskSettleToStore({
      store,
      args: { path: "cases/node/old" },
      effect: "read",
      status: "failed",
      toolId: "read_file",
      output: { issues: ["Permission denied"] },
    });
    const result = recordPhaseOutcome({
      store,
      args: {
        outcome: "complete",
        summary: "unchanged",
        unchanged: [{ path: "cases/node/old", reason: "already removed" }],
      },
    });
    expect(result).toMatchObject({
      ok: false,
      reasonCode: "outcome_rejected_unchanged_unread",
    });
  });

  it("blocked claim marks the row blocked and records the blocker", () => {
    const store = storeWithDesk();
    const result = recordPhaseOutcome({
      store,
      args: { outcome: "blocked", summary: "needs credentials", blocker: "auth" },
    });
    expect(result).toMatchObject({ ok: true, blocked: true });
    expect(statusOf(store, "phase-5")).toBe("blocked");
    expect(store.getSlice(PHASE_BLOCKER_SLICE)).toMatchObject({
      taskId: "phase-5",
      blocker: "auth",
    });
  });

  it("verify rows settle only from a recorded passing command", () => {
    const store = storeWithDesk();
    store.setSlice("taskList", {
      ...desk(),
      items: desk().items.map((item) =>
        item.id === "phase-5"
          ? { ...item, status: "done" as const }
          : { ...item, status: "active" as const },
      ),
    });
    const missing = recordPhaseOutcome({
      store,
      args: { outcome: "complete", summary: "tests pass" },
    });
    expect(missing.reasonCode).toBe("outcome_rejected_verify_missing");
    expect(missing.content).toContain("pnpm test");
    // Declared command passing settles directly without a claim.
    const codes = applyTaskSettleToStore({
      store,
      args: { argv: ["pnpm", "test"] },
      effect: "external",
      status: "succeeded",
      toolId: "run_readonly_command",
      output: { exitCode: 0 },
    });
    expect(codes).toContain("task_settle_advanced");
    expect(statusOf(store, "phase-6")).toBe("done");
  });

  it("keeps expectOutput that appears after the old 400-char excerpt window", () => {
    const store = storeWithDesk();
    store.setSlice("taskList", {
      ...desk(),
      items: desk().items.map((item) =>
        item.id === "phase-5"
          ? { ...item, status: "done" as const }
          : {
              ...item,
              status: "active" as const,
              expectOutput: "billing-kitchen",
            },
      ),
    });
    const stdout = `${"profile platform areas\n".repeat(30)}billing-kitchen desktop\n`;
    expect(stdout.indexOf("billing-kitchen")).toBeGreaterThan(400);
    const codes = applyTaskSettleToStore({
      store,
      args: { argv: ["pnpm", "test"] },
      effect: "external",
      status: "succeeded",
      toolId: "run_readonly_command",
      output: { exitCode: 0, stdout },
    });
    expect(codes).toContain("task_settle_advanced");
    expect(statusOf(store, "phase-6")).toBe("done");
  });

  it("rejects with no active task", () => {
    const store = StoreManager.create("empty");
    expect(
      recordPhaseOutcome({
        store,
        args: { outcome: "complete", summary: "x" },
      }).reasonCode,
    ).toBe("outcome_rejected_no_active_task");
  });
});

describe("open-task reminders", () => {
  it("bound reminders per task for the life of the campaign", () => {
    let counts = recordOpenTaskReminder(undefined, "phase-5");
    for (let i = 1; i < MAX_OPEN_TASK_REMINDERS; i += 1) {
      expect(
        shouldRemindOpenTask({ writeCapable: true, counts, taskList: desk() }),
      ).toBe(true);
      counts = recordOpenTaskReminder(counts, "phase-5");
    }
    expect(
      shouldRemindOpenTask({ writeCapable: true, counts, taskList: desk() }),
    ).toBe(false);
    // Other phases keep their own budget.
    expect(
      shouldRemindOpenTask({
        writeCapable: true,
        counts,
        taskList: {
          ...desk(),
          items: [
            { ...desk().items[0]!, status: "done" },
            { ...desk().items[1]!, status: "active" },
          ],
        },
      }),
    ).toBe(true);
  });

  it("never reminds read-only turns or discovery desks", () => {
    expect(
      shouldRemindOpenTask({
        writeCapable: false,
        counts: undefined,
        taskList: desk(),
      }),
    ).toBe(false);
    expect(
      shouldRemindOpenTask({
        writeCapable: true,
        counts: undefined,
        taskList: { ...desk(), purpose: "discovery" },
      }),
    ).toBe(false);
  });

  it("does not read prose: text that mentions blockers still reminds", () => {
    expect(
      shouldRemindOpenTask({
        writeCapable: true,
        counts: undefined,
        taskList: desk(),
      }),
    ).toBe(true);
  });

  it("message names the tool and remaining targets", () => {
    const message = openTaskReminderMessage({
      taskList: desk(),
      remainingPaths: ["cases/node/old"],
    });
    expect(message).toContain("record_phase_outcome");
    expect(message).toContain("cases/node/old");
  });
});

describe("tool effect classification for the workspace mutation family", () => {
  it("treats move and directory delete as mutations", () => {
    for (const toolId of [
      "apply_patch",
      "delete_file",
      "delete_directory",
      "move_file",
    ]) {
      expect(classifyToolEffect(toolId)).toBe("mutate");
    }
    expect(classifyToolEffect("list_directory")).toBe("read");
    expect(classifyToolEffect("memory_graph_update")).toBe("read");
  });

  it("guided approval gates delete_directory like delete_file, not move", () => {
    const grant = { approvalMode: "when_required" as const };
    expect(
      needsMutationApproval({ effect: "mutate", grant, toolId: "delete_directory" }),
    ).toBe(true);
    expect(
      needsMutationApproval({ effect: "mutate", grant, toolId: "move_file" }),
    ).toBe(false);
  });
});

describe("record_phase_outcome definition", () => {
  it("requires outcome and summary", () => {
    expect(PHASE_OUTCOME_TOOL_DEFINITION.name).toBe("record_phase_outcome");
    expect(PHASE_OUTCOME_TOOL_DEFINITION.inputSchema).toMatchObject({
      required: ["outcome", "summary"],
    });
  });
});

describe("run-created scratch deletes", () => {
  it("tracks created files and exempts only their deletion under guided approval", async () => {
    const { StoreManager } = await import("../../helpers/store");
    const { recordRunCreatedPaths, targetsRunCreatedPath } = await import(
      "../../helpers/turn/RunCreatedPaths"
    );
    const { needsMutationApproval } = await import(
      "../../tools/NeedsMutationApproval"
    );
    const store = StoreManager.create("scratch-1");
    recordRunCreatedPaths(store, {
      applied: [
        { path: "tmp/probe.js", created: true, bytesWritten: 3 },
        { path: "src/existing.js", created: false, bytesWritten: 9 },
      ],
    });
    expect(
      targetsRunCreatedPath(store, "delete_file", { path: "./tmp/probe.js" }),
    ).toBe(true);
    expect(
      targetsRunCreatedPath(store, "delete_file", { path: "src/existing.js" }),
    ).toBe(false);
    expect(
      targetsRunCreatedPath(store, "apply_patch", { path: "tmp/probe.js" }),
    ).toBe(false);

    const guided = { approvalMode: "when_required" } as never;
    expect(
      needsMutationApproval({
        effect: "mutate",
        grant: guided,
        toolId: "delete_file",
        runCreatedTarget: true,
      }),
    ).toBe(false);
    expect(
      needsMutationApproval({
        effect: "mutate",
        grant: guided,
        toolId: "delete_file",
        runCreatedTarget: false,
      }),
    ).toBe(true);
    expect(
      needsMutationApproval({
        effect: "mutate",
        grant: { approvalMode: "every_mutation" } as never,
        toolId: "delete_file",
        runCreatedTarget: true,
      }),
    ).toBe(true);
  });
});

describe("recordPhaseOutcome environment refusals", () => {
  it("blocks the row and its same-check sibling as environment-limited after repeated refused completion claims", () => {
    const store = StoreManager.create("phase-outcome-env-stall");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        { id: "v1", title: "Run unit suite", status: "active", settleOn: "verify", verify: "pnpm test", phaseId: "verify" },
        { id: "v2", title: "Run unit suite again", status: "pending", settleOn: "verify", verify: "pnpm test -- --runInBand", phaseId: "verify" },
      ],
    } satisfies TaskList);
    applyTaskSettleToStore({
      store,
      args: { command: "pnpm", args: ["test"] },
      toolId: "run_command",
      effect: "process",
      status: "succeeded",
      output: {
        exitCode: 1,
        argv: ["pnpm", "test"],
        stderr: "Error: environment variable DATABASE_URL is not set",
      },
    });
    const claim = { outcome: "complete", summary: "tests ran", verifiedBy: "pnpm test" };
    const results = [1, 2, 3].map(() => recordPhaseOutcome({ store, args: claim }));
    expect(results[0]).toMatchObject({ ok: false, reasonCode: "outcome_rejected_environment_limited" });
    expect(results[2]).toMatchObject({ blocked: true });
    expect(statusOf(store, "v1")).toBe("blocked");
    expect(statusOf(store, "v2")).toBe("blocked");
    expect(
      store.getSlice<TaskList>("taskList")?.items.map((item) => item.blockedBy),
    ).toEqual(["environment", "environment"]);
    expect(store.getSlice<{ blocker?: string; environment?: { kind: string } }>(PHASE_BLOCKER_SLICE)).toMatchObject({
      blocker: "environment_limited:missing_config",
      environment: { kind: "missing_config", command: "pnpm test" },
    });
  });
});
