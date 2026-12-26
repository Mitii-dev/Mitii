import { describe, expect, it } from "vitest";

import type { TaskList } from "../../../modules/task-list";
import { applyTaskSettleToStore } from "../../helpers/task";
import { summarizeExecutedCommand } from "../../helpers/tool-recovery";
import { StoreManager } from "../../helpers/store";

describe("executed argv journal", () => {
  it("records executed argv when the model sent a command string", () => {
    const store = StoreManager.create("argv-journal");
    store.setSlice("taskList", {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [
        {
          id: "verify",
          title: "Run tests",
          status: "active",
          settleOn: "verify",
          verify: "pnpm test",
        },
      ],
    } satisfies TaskList);

    applyTaskSettleToStore({
      store,
      args: { command: "pnpm run test" },
      effect: "process",
      status: "succeeded",
      toolId: "run_command",
      output: {
        argv: ["pnpm", "test"],
        exitCode: 0,
        stdout: "ok\n",
      },
    });

    expect(store.getSlice<TaskList>("taskList")?.items[0]?.status).toBe("done");
    expect(
      summarizeExecutedCommand("run_command", {
        argv: ["pnpm", "test"],
        exitCode: 0,
      }),
    ).toBe('argv="pnpm test"');
  });

  it("stores the executed argv line when no verify row consumes the journal", () => {
    const store = StoreManager.create("argv-journal-record");
    applyTaskSettleToStore({
      store,
      args: { command: "pnpm  test" },
      effect: "process",
      status: "succeeded",
      toolId: "run_command",
      output: {
        argv: ["pnpm", "test"],
        exitCode: 0,
      },
    });
    const run = store.getSlice<{
      commands?: Array<{ commandLine: string }>;
    }>("activeTaskEvidence")?.commands?.[0];
    expect(run?.commandLine).toBe("pnpm test");
  });
});
