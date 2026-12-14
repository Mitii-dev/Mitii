import { describe, expect, it } from "vitest";

import type { TaskList } from "../../../modules/task-list";
import {
  PHASE_BLOCKER_SLICE,
  recordPhaseOutcome,
} from "../../helpers/campaign/RecordPhaseOutcome";
import {
  PHASE_OUTCOME_STALL_LIMIT,
  fingerprintTaskEvidence,
} from "../../helpers/campaign/PhaseOutcomeStall";
import { StoreManager } from "../../helpers/store";
import { applyTaskSettleToStore } from "../../helpers/task";

const operationDesk = (): TaskList => ({
  schemaVersion: 1,
  source: "agent",
  purpose: "execution",
  title: "Current ask",
  items: [
    {
      id: "ask-1",
      title: "Apply the requested change",
      status: "active",
    },
  ],
});

const claim = { outcome: "complete", summary: "done" };

function newStore() {
  const store = StoreManager.create("phase-outcome-stall");
  store.setSlice("taskList", operationDesk());
  return store;
}

describe("phase without write targets settles on command evidence", () => {
  it("accepts a complete claim after a program run changed the workspace", () => {
    const store = newStore();
    applyTaskSettleToStore({
      store,
      args: { argv: ["any-program", "--apply"] },
      effect: "process",
      status: "succeeded",
      toolId: "run_command",
      output: { exitCode: 0, argv: ["any-program", "--apply"] },
    });
    const result = recordPhaseOutcome({ store, args: claim });
    expect(result).toMatchObject({
      ok: true,
      reasonCode: "outcome_accepted_command_evidence",
      settled: true,
    });
    expect(
      store.getSlice<TaskList>("taskList")?.items[0]?.status,
    ).toBe("done");
  });
});

describe("repeated outcome rejection without new evidence", () => {
  it("blocks the phase on the limit instead of spending more turns", () => {
    const store = newStore();
    for (let attempt = 1; attempt < PHASE_OUTCOME_STALL_LIMIT; attempt += 1) {
      const rejected = recordPhaseOutcome({ store, args: claim });
      expect(rejected).toMatchObject({
        ok: false,
        reasonCode: "outcome_rejected_no_evidence",
        blocked: false,
      });
    }
    const stalled = recordPhaseOutcome({ store, args: claim });
    expect(stalled).toMatchObject({ ok: false, blocked: true });
    expect(stalled.reasonCodes).toContain("phase_outcome_stalled_blocked");
    expect(store.getSlice<TaskList>("taskList")?.items[0]?.status).toBe(
      "blocked",
    );
    expect(store.getSlice(PHASE_BLOCKER_SLICE)).toMatchObject({
      taskId: "ask-1",
      blocker: "outcome_stalled:outcome_rejected_no_evidence",
    });
  });

  it("restarts the count when new evidence was gathered in between", () => {
    const store = newStore();
    for (let attempt = 1; attempt < PHASE_OUTCOME_STALL_LIMIT; attempt += 1) {
      recordPhaseOutcome({ store, args: claim });
    }
    applyTaskSettleToStore({
      store,
      args: { path: "notes.txt" },
      effect: "read",
      status: "succeeded",
      toolId: "read_file",
    });
    const next = recordPhaseOutcome({ store, args: claim });
    expect(next).toMatchObject({ ok: false, blocked: false });
    expect(store.getSlice(PHASE_BLOCKER_SLICE)).toBeUndefined();
    expect(store.getSlice<TaskList>("taskList")?.items[0]?.status).toBe(
      "active",
    );
  });

  it("fingerprints evidence deterministically and distinguishes changes", () => {
    const base = { read: ["a"], commands: [{ commandLine: "x", exitCode: 0 }] };
    expect(fingerprintTaskEvidence(base)).toBe(fingerprintTaskEvidence({ ...base }));
    expect(fingerprintTaskEvidence(base)).not.toBe(
      fingerprintTaskEvidence({ ...base, read: ["a", "b"] }),
    );
  });
});
