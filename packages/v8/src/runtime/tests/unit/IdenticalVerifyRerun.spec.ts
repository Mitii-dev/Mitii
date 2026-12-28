import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import { SETTLE_VERIFY_IDENTICAL_RERUN } from "../../helpers/campaign/IdenticalVerifyRerun";
import {
  PHASE_BLOCKER_SLICE,
  recordPhaseOutcome,
} from "../../helpers/campaign/RecordPhaseOutcome";
import { StoreManager } from "../../helpers/store";
import { applyTaskSettleToStore } from "../../helpers/task";
import { scoreFinishVerifyEvidence } from "../../helpers/task/ScoreFinishVerifyEvidence";

const EXPECT = "# fail 0";
const NODE_OUTPUT = "ℹ tests 4\nℹ pass 4\nℹ fail 0";

function plan(changeSummary = "Fix the money helper"): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Fix the smoke tests",
    assumptions: [],
    openQuestions: [],
    contextReviewed: [],
    constraints: [],
    dimensions: {
      scope: "package",
      risk: "low",
      clarity: "clear",
      complexity: "simple",
      changeImpact: ["code"],
    },
    phases: [
      {
        id: "phase-1",
        name: "Change",
        purpose: "Fix",
        steps: [
          {
            id: "change-1",
            intent: "Fix money",
            targetRefs: ["src/money.js"],
            write: ["src/money.js"],
            actionSummary: changeSummary,
            expectedOutcome: "Money formats",
            riskLevel: "low",
          },
        ],
        dependencies: [],
        successCriteria: [],
      },
      {
        id: "phase-verify",
        name: "Verify",
        purpose: "Prove",
        steps: [
          {
            id: "verify-test",
            intent: "Run tests",
            targetRefs: ["package.json"],
            actionSummary: "Run the tests",
            expectedOutcome: "Tests pass",
            verification: "npm run test",
            expectOutput: EXPECT,
            riskLevel: "low",
          },
        ],
        dependencies: ["phase-1"],
        successCriteria: [],
      },
    ],
    risks: [],
    alternatives: [],
    verification: { checks: [], manualQa: [], commands: [] },
    approvalRequired: false,
    processHintsApplied: [],
  };
}

function newStore(planArtifact: PlanArtifact = plan()) {
  const store = StoreManager.create("identical-verify-rerun");
  store.setSlice("taskList", {
    schemaVersion: 1,
    source: "plan",
    purpose: "execution",
    title: "Fix the smoke tests",
    items: [
      {
        id: "phase-verify",
        title: "Verify",
        status: "active",
        phaseId: "phase-verify",
        settleOn: "verify",
        verify: "npm run test",
        expectOutput: EXPECT,
      },
    ],
  } satisfies TaskList);
  store.setSlice("planArtifact", planArtifact);
  return store;
}

const journal: Array<Record<string, unknown>> = [];

function run(
  store: ReturnType<typeof newStore>,
  argv: string[],
  stdout: string,
  exitCode = 0,
) {
  const output = { argv, exitCode, stdout };
  journal.push({
    toolId: "run_command",
    status: "succeeded",
    outputPreview: JSON.stringify(output),
    exitCode,
  });
  applyTaskSettleToStore({
    store,
    args: { argv },
    effect: "process",
    status: exitCode === 0 ? "succeeded" : "failed",
    toolId: "run_command",
    output,
  });
}

const npmTest = (store: ReturnType<typeof newStore>, stdout = NODE_OUTPUT, exitCode = 0) =>
  run(store, ["npm", "run", "test"], stdout, exitCode);

const claim = { outcome: "complete", summary: "Tests pass." };
const rowStatus = (store: ReturnType<typeof newStore>) =>
  store.getSlice<TaskList>("taskList")?.items[0]?.status;

describe("identical reruns of a declared verify command", () => {
  it("explains the gap once, then accepts on exit code when the expected text was never seen", () => {
    journal.length = 0;
    const store = newStore();
    npmTest(store);
    const first = recordPhaseOutcome({ store, args: claim });
    expect(first).toMatchObject({
      ok: false,
      reasonCode: "outcome_rejected_verify_missing",
      blocked: false,
    });
    expect(first.content).toContain('Exit 0 matched, but \\"# fail 0\\" is not in its output.');
    expect(first.content).toContain("will not be asked for again");

    npmTest(store);
    const second = recordPhaseOutcome({ store, args: claim });
    expect(second).toMatchObject({ ok: true, settled: true });
    expect(second.reasonCodes).toEqual(
      expect.arrayContaining([
        SETTLE_VERIFY_IDENTICAL_RERUN,
        "settle_verify_expect_output_unobserved_waived",
      ]),
    );
    expect(rowStatus(store)).toBe("done");

    const finalPlan = store.getSlice<PlanArtifact>("planArtifact")!;
    expect(finalPlan.phases[1]!.steps[0]!.expectOutput).toBeUndefined();
    const finish = scoreFinishVerifyEvidence({ plan: finalPlan, journal });
    expect(finish).toMatchObject({ failed: false, passed: true });
  });

  it("blocks instead of asking a third time when the expected text was seen elsewhere", () => {
    const store = newStore();
    run(store, ["node", "--test", "--test-reporter=tap", "test/smoke.test.js"], `TAP\n${EXPECT}`);
    npmTest(store);
    expect(recordPhaseOutcome({ store, args: claim }).blocked).toBe(false);
    npmTest(store);
    const second = recordPhaseOutcome({ store, args: claim });
    expect(second).toMatchObject({ ok: false, blocked: true });
    expect(second.reasonCodes).toContain(SETTLE_VERIFY_IDENTICAL_RERUN);
    expect(rowStatus(store)).toBe("blocked");
    expect(store.getSlice(PHASE_BLOCKER_SLICE)).toMatchObject({
      blocker: SETTLE_VERIFY_IDENTICAL_RERUN,
    });
    expect(store.getSlice<PlanArtifact>("planArtifact")!.phases[1]!.steps[0]!.expectOutput).toBe(
      EXPECT,
    );
  });

  it("blocks when a Change step of the plan writes the expected text", () => {
    const store = newStore(plan(`Print "${EXPECT}" in the summary line`));
    npmTest(store);
    recordPhaseOutcome({ store, args: claim });
    npmTest(store);
    expect(recordPhaseOutcome({ store, args: claim })).toMatchObject({ blocked: true });
  });

  it("an edit between the runs resets the count", () => {
    const store = newStore();
    npmTest(store);
    recordPhaseOutcome({ store, args: claim });
    store.setSlice("changedFiles", ["src/money.js"]);
    npmTest(store);
    const second = recordPhaseOutcome({ store, args: claim });
    expect(second).toMatchObject({
      ok: false,
      reasonCode: "outcome_rejected_verify_missing",
      blocked: false,
    });
    expect(second.reasonCodes).not.toContain(SETTLE_VERIFY_IDENTICAL_RERUN);
  });

  it("a different exit code is judged normally", () => {
    const store = newStore();
    npmTest(store);
    recordPhaseOutcome({ store, args: claim });
    npmTest(store, "ℹ fail 1", 1);
    const second = recordPhaseOutcome({ store, args: claim });
    expect(second).toMatchObject({ reasonCode: "outcome_rejected_verify_missing", blocked: false });
    expect(second.reasonCodes).not.toContain(SETTLE_VERIFY_IDENTICAL_RERUN);
  });

  it("a report with no new run is left to the stall rule", () => {
    const store = newStore();
    npmTest(store);
    recordPhaseOutcome({ store, args: claim });
    const again = recordPhaseOutcome({ store, args: claim });
    expect(again.reasonCodes).not.toContain(SETTLE_VERIFY_IDENTICAL_RERUN);
    expect(again.blocked).toBe(false);
  });
});
