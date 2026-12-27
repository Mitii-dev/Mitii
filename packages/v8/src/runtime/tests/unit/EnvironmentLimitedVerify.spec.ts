import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import { assembleCampaignEndingAnswer } from "../../helpers/campaign/AssembleCampaignEndingAnswer";
import { environmentLimitedVerifyCommands } from "../../helpers/campaign/EnvironmentLimitedBlock";
import {
  finishTaskCampaign,
  resolveCampaignFinishStatus,
  resolveCloseoutVerifyVerdict,
} from "../../helpers/campaign/FinishTaskCampaign";
import {
  PHASE_BLOCKER_SLICE,
  recordPhaseOutcome,
  type PhaseBlockerRecord,
} from "../../helpers/campaign/RecordPhaseOutcome";
import { StoreManager } from "../../helpers/store";
import { applyTaskSettleToStore, hasOpenExecutionChecklist } from "../../helpers/task";
import { resolveFinishAgentEvidence } from "../../helpers/task/ResolveFinishAgentEvidence";
import {
  finishAgentVerifyFlags,
  scoreFinishVerifyEvidence,
} from "../../helpers/task/ScoreFinishVerifyEvidence";
import {
  agentOutcomeFromVerifyFlags,
  resolveRunVerifyVerdict,
} from "../../helpers/verify/ResolveRunVerifyVerdict";

const SMOKE = "npm run test:profile -- smoke desktop";
const REGRESSION = "npm run test:profile -- regression desktop";
const REFUSAL = "Error: APPIUM_HOST is missing from your .env file.";

function desk(): TaskList {
  return {
    schemaVersion: 1,
    source: "plan",
    purpose: "execution",
    items: [
      { id: "edit", title: "Add profiles", status: "done", settleOn: "writes", phaseId: "build" },
      { id: "smoke", title: "Run smoke", status: "active", settleOn: "verify", verify: SMOKE, phaseId: "verify" },
      { id: "regression", title: "Run regression", status: "pending", settleOn: "verify", verify: REGRESSION, phaseId: "verify" },
    ],
  };
}

function step(id: string, verification: string) {
  return {
    id,
    intent: `Run ${id}`,
    targetRefs: ["scripts/runProfile.ts"],
    actionSummary: `Run ${id} profile`,
    expectedOutcome: "Profile runs",
    verification,
    riskLevel: "low" as const,
  };
}

const plan: PlanArtifact = {
  schemaVersion: PLANNING_SCHEMA_VERSION,
  objective: "Add run profiles",
  assumptions: [],
  openQuestions: [],
  contextReviewed: [],
  constraints: [],
  dimensions: { scope: "package", risk: "low", clarity: "clear", complexity: "simple", changeImpact: ["code"] },
  phases: [
    {
      id: "verify",
      name: "Verify",
      purpose: "Prove",
      steps: [step("smoke", SMOKE), step("regression", REGRESSION)],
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

function refusedSmokeRun(store: ReturnType<typeof StoreManager.create>) {
  applyTaskSettleToStore({
    store,
    args: { command: "npm", args: ["run", "test:profile", "--", "smoke", "desktop"] },
    toolId: "run_command",
    effect: "process",
    status: "succeeded",
    output: { exitCode: 1, argv: SMOKE.split(" "), stderr: REFUSAL },
  });
}

const journal = [
  {
    toolId: "run_command",
    status: "succeeded",
    outputPreview: JSON.stringify({ exitCode: 1, argv: SMOKE.split(" "), hint: "APPIUM_HOST" }),
    outputExcerpt: REFUSAL,
    exitCode: 1,
  },
];

function finishOf(taskList: TaskList, finishJournal: typeof journal) {
  const environmentLimitedCommands = environmentLimitedVerifyCommands(taskList);
  const flags = finishAgentVerifyFlags(
    scoreFinishVerifyEvidence({ journal: finishJournal, plan, environmentLimitedCommands }),
  );
  const agentEvidence = resolveFinishAgentEvidence({
    journal: finishJournal,
    plan,
    environmentLimitedCommands,
  });
  const agentOutcome = agentOutcomeFromVerifyFlags(flags);
  const status = resolveCampaignFinishStatus({
    cancelling: false,
    suspendContinue: false,
    blockedRunner: false,
    taskList,
    plan,
  });
  const verifyVerdict = resolveCloseoutVerifyVerdict({
    ...(agentEvidence ? { agentEvidence } : {}),
    agentOutcome: agentOutcome ?? "none",
  });
  return {
    status,
    runVerdict: resolveRunVerifyVerdict(agentOutcome ? { agentOutcome } : {}),
    verifyVerdict,
    ending: assembleCampaignEndingAnswer({
      answer: "Profiles added.",
      status,
      taskList,
      changedFiles: ["scripts/runProfile.ts"],
      verifyVerdict,
    }),
  };
}

describe("environment-limited Verify", () => {
  it("blocks every Verify row on the refused suite in one outcome and finishes completed", () => {
    const store = StoreManager.create("env-limited-verify");
    store.setSlice("taskList", desk());
    refusedSmokeRun(store);

    const result = recordPhaseOutcome({
      store,
      args: { outcome: "blocked", summary: "Appium host is not configured here", blocker: "APPIUM_HOST missing" },
    });
    expect(result).toMatchObject({ ok: true, blocked: true });
    expect(result.reasonCodes).toContain("phase_outcome_environment_limited_blocked");

    const taskList = store.getSlice<TaskList>("taskList")!;
    // The second row is decided by the same refusal, with no model turn spent on it.
    expect(taskList.items.map((item) => [item.id, item.status, item.blockedBy])).toEqual([
      ["edit", "done", undefined],
      ["smoke", "blocked", "environment"],
      ["regression", "blocked", "environment"],
    ]);
    const blocker = store.getSlice<PhaseBlockerRecord>(PHASE_BLOCKER_SLICE);
    expect(blocker?.blocker).toBe("environment_limited:missing_config");
    expect(blocker?.environment).toEqual({ kind: "missing_config", line: REFUSAL, command: SMOKE });

    expect(finishTaskCampaign(taskList)).toEqual({
      complete: true,
      blocked: false,
      reasonCode: "campaign_finish_complete",
    });
    expect(hasOpenExecutionChecklist(taskList)).toBe(false);

    const finish = finishOf(taskList, journal);
    expect(finish.status).toBe("completed");
    expect(finish.runVerdict.reasonCodes).toEqual(["checks_unavailable"]);
    expect(finish.verifyVerdict).toEqual({ outcome: "environment_limited", command: SMOKE });
    expect(finish.ending).toContain(
      `Not verified: \`${SMOKE}\` could not run here (environment).`,
    );
    expect(finish.ending).not.toContain("is blocked");
  });

  it("scores rows blocked by the approval budget as environment even though they never ran", () => {
    const taskList: TaskList = {
      ...desk(),
      items: desk().items.map((item) =>
        item.id === "edit" ? item : { ...item, status: "blocked" as const, blockedBy: "environment" as const },
      ),
    };
    const score = scoreFinishVerifyEvidence({
      journal: [],
      plan,
      environmentLimitedCommands: environmentLimitedVerifyCommands(taskList),
    });
    expect(score.checks?.map((check) => check.outcome)).toEqual(["environment", "environment"]);
    expect(finishOf(taskList, []).status).toBe("completed");
    expect(finishOf(taskList, []).runVerdict.reasonCodes).toEqual(["checks_unavailable"]);
  });

  it("keeps a plain blocker on a Verify row as a user blocker that suspends", () => {
    const store = StoreManager.create("plain-blocker");
    store.setSlice("taskList", desk());
    const result = recordPhaseOutcome({
      store,
      args: { outcome: "blocked", summary: "Need the staging URL", blocker: "staging URL unknown" },
    });
    expect(result.reasonCodes).not.toContain("phase_outcome_environment_limited_blocked");
    const taskList = store.getSlice<TaskList>("taskList")!;
    expect(taskList.items.map((item) => item.status)).toEqual(["done", "blocked", "pending"]);
    expect(taskList.items[1]?.blockedBy).toBeUndefined();
    expect(store.getSlice<PhaseBlockerRecord>(PHASE_BLOCKER_SLICE)?.environment).toBeUndefined();
    expect(resolveCampaignFinishStatus({
      cancelling: false,
      suspendContinue: false,
      blockedRunner: false,
      taskList,
      plan,
    })).toBe("suspended");
  });

  it("ends partially completed when later work is still pending after the refused rows", () => {
    const base = desk();
    const taskList: TaskList = {
      ...base,
      items: [
        ...base.items.map((item) =>
          item.id === "edit" ? item : { ...item, status: "blocked" as const, blockedBy: "environment" as const },
        ),
        { id: "docs", title: "Update README", status: "pending", settleOn: "writes", phaseId: "docs" },
      ],
    };
    expect(finishTaskCampaign(taskList).reasonCode).toBe("campaign_finish_open");
    expect(hasOpenExecutionChecklist(taskList)).toBe(true);
  });
});
