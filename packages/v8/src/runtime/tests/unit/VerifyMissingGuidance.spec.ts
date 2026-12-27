import { describe, expect, it } from "vitest";

import {
  PLANNING_SCHEMA_VERSION,
  type PlanArtifact,
} from "../../../modules/planning";
import type { TaskItem, TaskList } from "../../../modules/task-list";
import { verifyMissingGuidance } from "../../helpers/campaign/VerifyMissingGuidance";
import { recordPhaseOutcome } from "../../helpers/campaign/RecordPhaseOutcome";
import { StoreManager } from "../../helpers/store";

type Step = PlanArtifact["phases"][number]["steps"][number];

function step(id: string, verification: string, extra: Partial<Step> = {}): Step {
  return {
    id,
    intent: id,
    targetRefs: ["package.json"],
    actionSummary: id,
    expectedOutcome: "passes",
    verification,
    riskLevel: "low",
    ...extra,
  };
}

function plan(steps: Step[]): PlanArtifact {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: "Prove the change",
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
        steps,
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
}

const verifyPlan = plan([
  step("list", "npm run test:profile -- --list", { expectOutput: "smoke" }),
  step("dry", "npm run test:profile -- smoke desktop --dry-run"),
  step("prose", "Check: the suite looks healthy"),
  step("sentence", "Run the tests and confirm they pass"),
]);

const activeRow: TaskItem = {
  id: "verify-list",
  title: "List profiles",
  status: "active",
  settleOn: "verify",
  verify: "npm run test:profile -- --list",
  expectOutput: "smoke",
  phaseId: "phase-verify",
};

describe("verifyMissingGuidance", () => {
  it("names every runnable phase command still lacking a passing run", () => {
    const text = verifyMissingGuidance({ item: activeRow, commands: [], plan: verifyPlan });
    expect(text).toContain("`npm run test:profile -- --list` (exit 0 and output containing \"smoke\")");
    expect(text).toContain("`npm run test:profile -- smoke desktop --dry-run` (exit 0)");
    expect(text).not.toContain("Check:");
    expect(text).not.toContain("the suite looks healthy");
    expect(text).not.toContain("Run the tests and confirm");
  });

  it("omits phase commands that already passed or belong to settled rows", () => {
    const passed = verifyMissingGuidance({
      item: activeRow,
      commands: [
        {
          commandLine: "npm run test:profile -- smoke desktop --dry-run",
          exitCode: 0,
        },
      ],
      plan: verifyPlan,
    });
    expect(passed).not.toContain("--dry-run");
    const settled = verifyMissingGuidance({
      item: activeRow,
      commands: [],
      plan: verifyPlan,
      doneVerifyCommands: ["npm run test:profile -- smoke desktop --dry-run"],
    });
    expect(settled).not.toContain("--dry-run");
  });

  it("keeps the last output excerpt when the active command ran and missed", () => {
    const text = verifyMissingGuidance({
      item: activeRow,
      commands: [
        {
          commandLine: "npm run test:profile -- --list",
          exitCode: 0,
          outputExcerpt: "profiles: none",
        },
      ],
      plan: verifyPlan,
    });
    expect(text).toContain("ran, but it did not meet exit 0 and output containing \"smoke\"");
    expect(text).toContain("Last recorded output: profiles: none");
    expect(text).toContain("--dry-run");
  });

  it("never presents a prose Check: row as a command", () => {
    const text = verifyMissingGuidance({
      item: { ...activeRow, verify: "Check: suite is green", expectOutput: undefined },
      commands: [],
    });
    expect(text).not.toContain("Check:");
    expect(text).toContain("Run the verification command");
  });

  it("is wired into record_phase_outcome rejections through the plan slice", () => {
    const store = StoreManager.create("verify-guidance");
    const taskList: TaskList = {
      schemaVersion: 1,
      source: "plan",
      purpose: "execution",
      items: [activeRow],
    };
    store.setSlice("taskList", taskList);
    store.setSlice("planArtifact", verifyPlan);
    const result = recordPhaseOutcome({
      store,
      args: { outcome: "complete", summary: "looks fine" },
    });
    expect(result.reasonCode).toBe("outcome_rejected_verify_missing");
    const body = JSON.parse(result.content) as { next?: string };
    expect(body.next).toContain("npm run test:profile -- --list");
    expect(body.next).toContain("npm run test:profile -- smoke desktop --dry-run");
  });
});
