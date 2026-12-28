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

type Score = ReturnType<typeof scoreFinishVerifyEvidence>;

/** Verdict fields only; per-command results are asserted through `outcomes`. */
function verdict(score: Score): Omit<Score, "checks"> {
  const { checks: _checks, ...rest } = score;
  return rest;
}

function outcomes(score: Score): string[] {
  return (score.checks ?? []).map((check) => check.outcome);
}

function flags(score: Score) {
  const { declaredChecks: _declared, ...rest } = finishAgentVerifyFlags(score);
  return rest;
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
    expect(verdict(score)).toEqual({ failed: false, unavailable: false, passed: true });
    expect(score.checks).toEqual([
      { command: "npm test", outcome: "met", expectedExit: 1, exitCode: 1, outputTail: "1 failed" },
    ]);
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
    expect(verdict(score)).toEqual({ failed: false, unavailable: true, passed: false });
    expect(score.checks).toEqual([
      { command: "pnpm test:smoke", outcome: "not_run", expectedExit: 0 },
    ]);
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
    expect(verdict(score)).toEqual({ failed: false, unavailable: false, passed: false });
    expect(outcomes(score)).toEqual(["leftover"]);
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
    expect(outcomes(score)).toEqual(["wrong_exit"]);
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
    expect(verdict(score)).toEqual({ failed: false, unavailable: false, passed: true });
    expect(outcomes(score)).toEqual(["met"]);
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
    expect(verdict(score)).toEqual({ failed: false, unavailable: false, passed: true });
    expect(outcomes(score)).toEqual(["met"]);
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
    expect(verdict(score)).toEqual({ failed: false, unavailable: false, passed: true });
    expect(outcomes(score)).toEqual(["met"]);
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
    expect(verdict(partial)).toEqual({ failed: false, unavailable: true, passed: false });
    expect(outcomes(partial)).toEqual(["met", "not_run"]);
    expect(flags(partial)).toEqual({
      agentVerifyUnavailable: true,
    });

    const all = scoreFinishVerifyEvidence({
      plan,
      journal: [
        run(["npx", "tsc", "--noEmit"], 0, "ok"),
        run(["pnpm", "test:unit"], 0, "12 passed"),
      ],
    });
    expect(flags(all)).toEqual({ agentVerifyPassed: true });
    expect(finishAgentVerifyFlags(all).declaredChecks?.map((check) => check.outcome)).toEqual([
      "met",
      "met",
    ]);
  });

  it("scores a run stopped by missing .env configuration as environment, not wrong_exit", () => {
    const argv = ["npm", "run", "test:profile", "--", "smoke", "desktop"];
    const plan = planWithVerify({
      id: "verify-profile",
      intent: "Run smoke profile",
      targetRefs: ["scripts/runProfile.ts"],
      actionSummary: "Run smoke profile on desktop",
      expectedOutcome: "Profile runs",
      verification: argv.join(" "),
      riskLevel: "low",
    });
    const journal = [
      {
        toolId: "run_command",
        status: "succeeded",
        outputPreview: productionPreview(argv, 1, "Error: APPIUM_HOST"),
        outputExcerpt: [
          "> billbuddy-test-suite@1.0.0 test:profile",
          "Error: APPIUM_HOST is missing from your .env file.",
          "    at requireEnv (scripts/helpers/env.ts:12:11)",
        ].join("\n"),
        exitCode: 1,
      },
    ];
    const score = scoreFinishVerifyEvidence({ plan, journal });
    expect(score).toMatchObject({ failed: false, unavailable: true });
    expect(outcomes(score)).toEqual(["environment"]);
    expect(resolveFinishAgentEvidence({ journal, plan })?.outcome).toBe("could_not_run");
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
    expect(flags(score)).toEqual({
      agentVerifyUnavailable: true,
      agentVerifyEnvironmentLimited: true,
    });
    expect(outcomes(score)).toEqual(["environment"]);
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
    expect(flags(score)).toEqual({ agentVerifyFailed: true });
    expect(outcomes(score)).toEqual(["wrong_exit"]);
  });

  it("records why a passing run missed its expected output, with the output tail", () => {
    const plan = planWithVerify({
      id: "verify-test",
      intent: "Smoke tests pass",
      targetRefs: ["package.json"],
      actionSummary: "Run the smoke tests",
      expectedOutcome: "No failures",
      verification: "npm run test",
      expectedExit: 0,
      expectOutput: "# fail 0",
      riskLevel: "low",
    });
    const output = "✔ health payload (1ms)\nℹ tests 4\nℹ pass 4\nℹ fail 0";
    const score = scoreFinishVerifyEvidence({
      plan,
      journal: [
        run(["npm", "run", "test"], 0, output),
        run(["node", "--test", "--test-reporter=tap", "test/smoke.test.js"], 0, "# fail 0"),
      ],
    });
    expect(score.failed).toBe(true);
    expect(score.checks).toEqual([
      {
        command: "npm run test",
        outcome: "missing_output",
        expectedExit: 0,
        expectOutput: "# fail 0",
        exitCode: 0,
        outputTail: output,
      },
    ]);
    expect(finishAgentVerifyFlags(score).declaredChecks).toEqual(score.checks);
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

  it("scores a quoted node -e declared check as met by its argv run", () => {
    const script = "const fs=require('fs');if(!fs.existsSync('a.ts'))process.exit(1)";
    const score = scoreFinishVerifyEvidence({
      plan: planWithVerify({
        id: "verify-tags",
        intent: "Check tag coverage",
        targetRefs: ["test/specs"],
        actionSummary: "Run the inline check",
        expectedOutcome: "Exit 0",
        verification: `node -e "${script}"`,
        riskLevel: "low",
      }),
      journal: [run(["node", "-e", script], 0)],
    });
    expect(verdict(score)).toEqual({ failed: false, unavailable: false, passed: true });
    expect(outcomes(score)).toEqual(["met"]);
  });
});
