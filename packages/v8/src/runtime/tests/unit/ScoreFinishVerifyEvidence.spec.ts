import { describe, expect, it } from "vitest";

import { PLANNING_SCHEMA_VERSION, type PlanArtifact } from "../../../modules/planning";
import { resolveFinishAgentEvidence } from "../../helpers/task/ResolveFinishAgentEvidence";
import {
  finishAgentVerifyFlags,
  scoreFinishVerifyEvidence,
} from "../../helpers/task/ScoreFinishVerifyEvidence";

function planWithVerify(step: PlanArtifact["phases"][number]["steps"][number]): PlanArtifact {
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
        steps: [step],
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

function run(argv: string[], exitCode: number, stdout?: string) {
  return {
    toolId: "run_command",
    status: "succeeded" as const,
    outputPreview: JSON.stringify({
      argv,
      exitCode,
      ...(stdout ? { stdout } : {}),
    }),
    exitCode,
  };
}

function productionPreview(argv: string[], exitCode: number, hint: string) {
  return JSON.stringify({
    exitCode,
    argv,
    hint,
  });
}

describe("scoreFinishVerifyEvidence", () => {
  it("does not fail finish solely because a declared expected exit is non-zero", () => {
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-npm",
        intent: "Confirm the failing baseline",
        targetRefs: ["package.json"],
        actionSummary: "Run npm test",
        expectedOutcome: "Baseline still fails",
        verification: "npm test",
        expectedExit: 1,
        riskLevel: "low",
      }),
      journal: [run(["npm", "test"], 1, "1 failed")],
    });
    expect(score).toEqual({ failed: false, unavailable: false, passed: true });
  });

  it("fails finish when a declared smoke command exits 1", () => {
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-smoke",
        intent: "Run the smoke script",
        targetRefs: ["package.json"],
        actionSummary: "Run the smoke script",
        expectedOutcome: "Smoke passes",
        verification: "pnpm test:smoke",
        riskLevel: "low",
      }),
      journal: [run(["pnpm", "test:smoke"], 1)],
    });
    expect(score.failed).toBe(true);
    expect(score.unavailable).toBe(false);
  });

  it("marks declared commands unavailable when they never ran", () => {
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-smoke",
        intent: "Run the smoke script",
        targetRefs: ["package.json"],
        actionSummary: "Run the smoke script",
        expectedOutcome: "Smoke passes",
        verification: "pnpm test:smoke",
        riskLevel: "low",
      }),
      journal: [],
    });
    expect(score).toEqual({ failed: false, unavailable: true, passed: false });
  });

  it("blocks a no-plan finish when typecheck failed", () => {
    const score = scoreFinishVerifyEvidence({
      journal: [run(["pnpm", "typecheck"], 1)],
    });
    expect(score.failed).toBe(true);
  });

  it("does not fail finish when a declared typecheck repeats a leftover diagnostic", () => {
    const leftover = run(
      ["npx", "tsc", "--noEmit"],
      1,
      "test/Desktop/pages/NavigationPage.ts(10,7): error TS2415",
    );
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-tsc",
        intent: "Typecheck the change",
        targetRefs: ["tsconfig.json"],
        actionSummary: "Compile",
        expectedOutcome: "New files typecheck",
        verification: "npx tsc --noEmit",
        expectedExit: 0,
        riskLevel: "low",
      }),
      journal: [leftover, leftover],
      changedFiles: ["scripts/runProfile.ts"],
    });
    expect(score).toEqual({ failed: false, unavailable: false, passed: false });
  });

  it("fails finish when a declared typecheck reports a new error in a changed file", () => {
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-tsc",
        intent: "Typecheck the change",
        targetRefs: ["tsconfig.json"],
        actionSummary: "Compile",
        expectedOutcome: "New files typecheck",
        verification: "npx tsc --noEmit",
        expectedExit: 0,
        riskLevel: "low",
      }),
      journal: [
        run(["npx", "tsc", "--noEmit"], 0, "ok"),
        run(
          ["npx", "tsc", "--noEmit"],
          1,
          "scripts/runProfile.ts(10,3): error TS2614",
        ),
      ],
      changedFiles: ["scripts/runProfile.ts"],
    });
    expect(score.failed).toBe(true);
    expect(score.failedCommand).toBe("npx tsc --noEmit");
  });

  it("scores expectOutput from the journal excerpt when the compact preview is only the npm banner", () => {
    const argv = ["npm", "run", "doctor", "--", "--json"];
    const banner = "> billbuddy-test-suite@1.0.0 doctor";
    const excerpt = [
      banner,
      "> node scripts/doctor.mjs --json",
      '{ "ok": true, "checks": [{ "name": "cli", "ok": true }] }',
    ].join("\n");
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-doctor",
        intent: "Run the doctor JSON check",
        targetRefs: ["package.json"],
        actionSummary: "Doctor",
        expectedOutcome: "Doctor reports checks",
        verification: "npm run doctor -- --json",
        expectedExit: 0,
        expectOutput: "checks",
        riskLevel: "low",
      }),
      journal: [
        {
          toolId: "run_command",
          status: "succeeded",
          outputPreview: productionPreview(argv, 0, banner),
          outputExcerpt: excerpt,
          exitCode: 0,
        },
      ],
    });
    expect(score).toEqual({ failed: false, unavailable: false, passed: true });
  });

  it("fails when a truncated hint misses expectOutput and no excerpt carries the substring", () => {
    const argv = ["npm", "run", "doctor", "--", "--json"];
    const banner = "> billbuddy-test-suite@1.0.0 doctor";
    const journal = [
      {
        toolId: "run_command",
        status: "succeeded",
        outputPreview: productionPreview(argv, 0, banner),
        exitCode: 0,
      },
      {
        toolId: "run_command",
        status: "succeeded",
        outputPreview: productionPreview(argv, 0, banner),
        exitCode: 0,
      },
    ];
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-doctor",
        intent: "Run the doctor JSON check",
        targetRefs: ["package.json"],
        actionSummary: "Doctor",
        expectedOutcome: "Doctor reports checks",
        verification: "npm run doctor -- --json",
        expectedExit: 0,
        expectOutput: "checks",
        riskLevel: "low",
      }),
      journal,
    });
    expect(score.failed).toBe(true);
    expect(score.unavailable).toBe(false);
  });

  it("scores expectOutput from a --list table excerpt when the preview hint is the npm banner", () => {
    const argv = ["npm", "run", "test:profile", "--", "--list"];
    const banner = "> billbuddy-test-suite@1.0.0 test:profile";
    const excerpt = [banner, "smoke    desktop", "sanity   tablet"].join("\n");
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-list",
        intent: "List profiles",
        targetRefs: ["package.json"],
        actionSummary: "List",
        expectedOutcome: "Profiles listed",
        verification: "npm run test:profile -- --list",
        expectedExit: 0,
        expectOutput: "smoke",
        riskLevel: "low",
      }),
      journal: [
        {
          toolId: "run_command",
          status: "succeeded",
          outputPreview: productionPreview(argv, 0, banner),
          outputExcerpt: excerpt,
          exitCode: 0,
        },
      ],
    });
    expect(score).toEqual({ failed: false, unavailable: false, passed: true });
  });

  it("does not score a later npm run script as a declared npm run listing", () => {
    const plan = planWithVerify({
      id: "verify-list",
      intent: "List profiles",
      targetRefs: ["package.json"],
      actionSummary: "List profiles",
      expectedOutcome: "Profiles listed",
      verification: "npm run profiles:list",
      expectedExit: 0,
      expectOutput: "cross-critical",
      riskLevel: "low",
    });
    plan.verification.commands = ["npm run"];
    const score = scoreFinishVerifyEvidence({
      plan,
      journal: [
        {
          toolId: "run_command",
          status: "succeeded",
          outputPreview: productionPreview(
            ["npm", "run", "profiles:list"],
            0,
            "> app@1.0.0 profiles:list",
          ),
          outputExcerpt: "> app@1.0.0 profiles:list\ncross-critical",
          exitCode: 0,
        },
        {
          toolId: "run_command",
          status: "succeeded",
          outputPreview: productionPreview(
            ["npm", "run", "profiles:test"],
            0,
            "> app@1.0.0 profiles:test",
          ),
          outputExcerpt: "> app@1.0.0 profiles:test\n7 passed",
          exitCode: 0,
        },
      ],
    });
    expect(score).toEqual({ failed: false, unavailable: false, passed: true });
  });

  it("passes only when every declared command met its expectation", () => {
    const plan = planWithVerify({
      id: "verify-tsc",
      intent: "Typecheck",
      targetRefs: ["tsconfig.json"],
      actionSummary: "Compile",
      expectedOutcome: "Clean",
      verification: "npx tsc --noEmit",
      expectedExit: 0,
      riskLevel: "low",
    });
    plan.verification.commands = ["pnpm test:unit"];
    const partial = scoreFinishVerifyEvidence({
      plan,
      journal: [run(["npx", "tsc", "--noEmit"], 0, "ok")],
    });
    expect(partial).toEqual({ failed: false, unavailable: true, passed: false });
    expect(finishAgentVerifyFlags(partial)).toEqual({
      agentVerifyUnavailable: true,
    });

    const all = scoreFinishVerifyEvidence({
      plan,
      journal: [
        run(["npx", "tsc", "--noEmit"], 0, "ok"),
        run(["pnpm", "test:unit"], 0, "12 passed"),
      ],
    });
    expect(finishAgentVerifyFlags(all)).toEqual({ agentVerifyPassed: true });
  });

  it("scores an environment-refused declared command as unavailable, not failed", () => {
    const plan = planWithVerify({
      id: "verify-desktop",
      intent: "Run desktop suite",
      targetRefs: ["package.json"],
      actionSummary: "Run desktop suite",
      expectedOutcome: "Suite passes",
      verification: "npm run desktop:test",
      riskLevel: "low",
    });
    const journal = [
      {
        toolId: "run_readonly_command",
        status: "succeeded",
        outputPreview: productionPreview(["npm", "run", "desktop:test"], 1, "WARN webdriver"),
        outputExcerpt:
          "WARN webdriver: WebDriverError: session not created: Chrome instance exited.",
        exitCode: 1,
      },
    ];
    const score = scoreFinishVerifyEvidence({ plan, journal });
    expect(score).toMatchObject({
      failed: false,
      unavailable: true,
      passed: false,
      environmentLimitedCommand: "npm run desktop:test",
    });
    expect(finishAgentVerifyFlags(score)).toEqual({
      agentVerifyUnavailable: true,
      agentVerifyEnvironmentLimited: true,
    });
    expect(resolveFinishAgentEvidence({ journal, plan })).toMatchObject({
      outcome: "could_not_run",
      command: "npm run desktop:test",
    });
  });

  it("still fails a declared command that failed on its own logic", () => {
    const plan = planWithVerify({
      id: "verify-unit",
      intent: "Unit tests",
      targetRefs: ["package.json"],
      actionSummary: "Run unit tests",
      expectedOutcome: "Pass",
      verification: "npm test",
      riskLevel: "low",
    });
    const score = scoreFinishVerifyEvidence({
      plan,
      journal: [run(["npm", "test"], 1, "1 failing\nAssertionError: 1 !== 2")],
    });
    expect(score.failed).toBe(true);
    expect(score.environmentLimitedCommand).toBeUndefined();
    expect(finishAgentVerifyFlags(score)).toEqual({ agentVerifyFailed: true });
  });

  it("never reports passed without declared commands", () => {
    const score = scoreFinishVerifyEvidence({
      journal: [run(["pnpm", "test"], 0, "ok")],
    });
    expect(score.passed).toBeUndefined();
    expect(finishAgentVerifyFlags(score)).toEqual({});
  });

  it("does not let an undeclared expected-fail probe own finish evidence", () => {
    const plan = planWithVerify({
      id: "verify-smoke",
      intent: "Dry-run smoke",
      targetRefs: ["package.json"],
      actionSummary: "Dry-run smoke",
      expectedOutcome: "Smoke resolves",
      verification: "npm run test:profile -- smoke desktop --dry-run",
      expectedExit: 0,
      riskLevel: "low",
    });
    const journal = [
      run(["npm", "run", "test:profile", "--", "smoke", "desktop", "--dry-run"], 0, "ok"),
      run(
        ["npm", "run", "test:profile", "--", "nope", "desktop", "--dry-run"],
        1,
        "Unknown profile",
      ),
    ];
    const evidence = resolveFinishAgentEvidence({ journal, plan });
    expect(evidence?.outcome).toBe("passed");
    expect(evidence?.command).toContain("smoke desktop --dry-run");
  });
});
