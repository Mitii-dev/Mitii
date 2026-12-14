import { describe, expect, it } from "vitest";

import type { TaskList } from "../../../modules/task-list";
import { recordPhaseOutcome } from "../../helpers/campaign/RecordPhaseOutcome";
import { StoreManager } from "../../helpers/store";
import { ToolCallCache } from "../../helpers/store/ToolCallCache";
import { settleToolCallWithCache } from "../../helpers/turn/SettleToolCallWithCache";

const TARGET = "src/shared.ts";

const taskList = (): TaskList => ({
  schemaVersion: 1,
  source: "agent",
  purpose: "execution",
  title: "Plan",
  items: [
    {
      id: "phase-2",
      title: "Migrate caller",
      status: "active",
      write: [TARGET],
    },
  ],
});

describe("a cached read still counts as the active task inspecting the path", () => {
  it("lets an already-read file be declared unchanged after the reread", async () => {
    const store = StoreManager.create("cached-read-evidence");
    const toolCache = new ToolCallCache();
    let journal: Awaited<ReturnType<typeof settleToolCallWithCache>>["journal"] = [];
    const read = async (id: string) => {
      const result = await settleToolCallWithCache({
        journal,
        toolCache,
        store,
        toolId: "read_file",
        args: { path: TARGET },
        effect: "read",
        invocationId: id,
        execute: async () => ({ ok: true, output: { path: TARGET, content: "x" } }),
      });
      journal = result.journal;
      return result;
    };

    // An earlier phase read the file; this phase starts with no evidence.
    expect((await read("inv-1")).status).toBe("succeeded");
    store.setSlice("activeTaskEvidence", {});
    store.setSlice("taskList", taskList());

    const claim = {
      outcome: "complete",
      summary: "already satisfied",
      unchanged: [{ path: TARGET, reason: "already migrated" }],
    };
    expect(recordPhaseOutcome({ store, args: claim })).toMatchObject({
      ok: false,
      reasonCode: "outcome_rejected_unchanged_unread",
    });

    // Reading it again is served from cache, and must still count.
    expect((await read("inv-2")).status).toBe("skipped_cache");
    expect(recordPhaseOutcome({ store, args: claim })).toMatchObject({ ok: true });
  });

  it("records a command stopped at its time limit so the verify claim says so", async () => {
    const store = StoreManager.create("timed-out-verify");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "agent",
      purpose: "execution",
      title: "Plan",
      items: [
        {
          id: "verify",
          title: "Verify",
          status: "active",
          settleOn: "verify",
          verify: "pnpm test",
        },
      ],
    } satisfies TaskList);
    await settleToolCallWithCache({
      journal: [],
      toolCache: new ToolCallCache(),
      store,
      toolId: "run_command",
      args: { argv: ["pnpm", "test"] },
      effect: "process",
      invocationId: "inv-timeout",
      execute: async () => ({
        ok: false,
        reasonCode: "timeout",
        output: { argv: ["pnpm", "test"], exitCode: null, stdout: "partial" },
      }),
    });
    expect(
      recordPhaseOutcome({
        store,
        args: { outcome: "complete", summary: "tests pass", verifiedBy: "pnpm test" },
      }),
    ).toMatchObject({
      ok: false,
      reasonCode: "outcome_rejected_verify_timed_out",
    });
  });
});
