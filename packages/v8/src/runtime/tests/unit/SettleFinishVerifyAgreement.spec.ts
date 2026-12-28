import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import {
  evaluatePhaseOutcome,
  type RecordedCommandRun,
  type TaskItem,
} from "../../../modules/task-list";
import { scoreFinishVerifyEvidence } from "../../helpers/task/ScoreFinishVerifyEvidence";

const DECLARED = "npm run test";
const EXPECT = "# fail 0";

const row: TaskItem = {
  id: "phase-verify",
  title: "Verify",
  status: "active",
  settleOn: "verify",
  verify: DECLARED,
  expectOutput: EXPECT,
};

const plan: PlanArtifact = {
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
          verification: DECLARED,
          expectOutput: EXPECT,
          riskLevel: "low",
        },
      ],
      dependencies: [],
      successCriteria: [],
    },
  ],
  risks: [],
  alternatives: [],
  verification: { checks: [], manualQa: [], commands: [] },
  approvalRequired: false,
  processHintsApplied: [],
};

type Run = { commandLine: string; exitCode: number; output: string };

const NODE_DEFAULT: Run = { commandLine: DECLARED, exitCode: 0, output: "ℹ pass 4\nℹ fail 0" };
const TAP_OTHER: Run = {
  commandLine: "node --test --test-reporter=tap test/smoke.test.js",
  exitCode: 0,
  output: "TAP version 13\n# pass 4\n# fail 0",
};
const TAP_DECLARED: Run = {
  commandLine: "npm run test -- --test-reporter=tap",
  exitCode: 0,
  output: "# pass 4\n# fail 0",
};

function judge(runs: Run[], verifiedBy?: string) {
  const settle = evaluatePhaseOutcome({
    item: row,
    claim: {
      outcome: "complete",
      summary: "Tests pass.",
      ...(verifiedBy ? { verifiedBy } : {}),
    },
    mutations: [],
    readPaths: [],
    commandRuns: runs.map(
      (run): RecordedCommandRun => ({
        commandLine: run.commandLine,
        exitCode: run.exitCode,
        outputExcerpt: run.output,
        mayChangeWorkspace: true,
      }),
    ),
  });
  const finish = scoreFinishVerifyEvidence({
    plan,
    journal: runs.map((run) => ({
      toolId: "run_command",
      status: "succeeded",
      outputPreview: JSON.stringify({
        argv: run.commandLine.split(" "),
        exitCode: run.exitCode,
        stdout: run.output,
      }),
      exitCode: run.exitCode,
    })),
  });
  return { settled: settle.accepted, finishMet: finish.passed === true && !finish.failed };
}

describe("settle and finish judge a declared verify row the same way", () => {
  it("the 01:52 shape: another command printing the expectation settles nothing", () => {
    const verdict = judge([NODE_DEFAULT, NODE_DEFAULT, TAP_OTHER], TAP_OTHER.commandLine);
    expect(verdict).toEqual({ settled: false, finishMet: false });
  });

  it("the declared command with extra arguments counts for both", () => {
    expect(judge([NODE_DEFAULT, TAP_DECLARED])).toEqual({ settled: true, finishMet: true });
  });

  it("both judge by the latest run of the declared command", () => {
    expect(judge([TAP_DECLARED, NODE_DEFAULT])).toEqual({ settled: false, finishMet: false });
  });
});
