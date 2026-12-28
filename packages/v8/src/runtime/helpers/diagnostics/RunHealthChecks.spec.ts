import { describe, expect, it } from "vitest";

import { analyzeRunEvents, runEventsReportSchema } from "./AnalyzeRunEvents";
import { runHealthChecks, RUN_HEALTH_CHECK_IDS, TOOL_LOOP_MIN } from "./RunHealthChecks";

const line = (value: unknown): string => JSON.stringify(value);
const declared = (outcome: string) => ({
  command: "npm run profiles:list",
  outcome,
  expectedExit: 0,
  exitCode: 0,
});

/** The Dec 26 22:22 shape: declared met, runner asked for repair, closeout said Verified. */
const dec26Mislabelled = [
  line({ kind: "run_start" }),
  line({
    kind: "event",
    type: "stage_completed",
    stage: "discovery",
    discoveryStop: { reasonCode: "discovery_model_loop_turn_cap", modelTurns: 64 },
  }),
  ...Array.from({ length: 6 }, () =>
    line({
      kind: "event",
      type: "tool_completed",
      toolName: "search_files",
      summary: "search_files src",
      status: "succeeded",
    }),
  ),
  line({
    kind: "event",
    type: "verification_completed",
    status: "implemented_unverified",
    reasonCodes: ["no_applicable_checks"],
    runnerStatus: "repair_requested",
    runnerReasonCodes: ["checks_failed", "verification_repair_requested"],
    declaredChecks: [declared("met"), declared("met")],
  }),
  line({
    kind: "run_end",
    answer: "Changed src/a.ts. Verified: Passed via `npm run test:profile -- --list`.",
  }),
];

const cleanRun = [
  line({ kind: "run_start" }),
  line({
    kind: "event",
    type: "stage_completed",
    stage: "discovery",
    discoveryStop: { reasonCode: "discovery_dig_verdict_stable", modelTurns: 4 },
  }),
  line({
    kind: "event",
    type: "tool_completed",
    toolName: "search_files",
    summary: 'search_files query="taxRate" path=src',
    status: "succeeded",
  }),
  line({
    kind: "event",
    type: "verification_completed",
    status: "verified_success",
    reasonCodes: ["checks_passed"],
    runnerStatus: "passed",
    declaredChecks: [declared("met")],
  }),
  line({ kind: "run_end", answer: "Changed src/a.ts. Verified: checks passed." }),
];

const byId = (report: ReturnType<typeof analyzeRunEvents>) =>
  Object.fromEntries(report.health.map((check) => [check.id, check]));

describe("run health checks", () => {
  it("fails every check the Dec 26 mislabelled run tripped", () => {
    const report = analyzeRunEvents(dec26Mislabelled);
    expect(runEventsReportSchema.parse(report)).toEqual(report);
    const checks = byId(report);
    expect(checks.declared_met_but_unverified?.ok).toBe(false);
    expect(checks.closeout_contradicts_verdict?.ok).toBe(false);
    expect(checks.runner_mislabel?.ok).toBe(false);
    expect(checks.discovery_hit_cap?.ok).toBe(false);
    expect(checks.discovery_hit_cap?.detail).toContain("discovery_model_loop_turn_cap");
    expect(checks.tool_loop?.ok).toBe(false);
    expect(checks.tool_loop?.detail).toContain("x6 search_files");
  });

  it("passes every check on a clean run", () => {
    const report = analyzeRunEvents(cleanRun);
    expect(report.health.map((check) => check.id)).toEqual([...RUN_HEALTH_CHECK_IDS]);
    expect(report.health.every((check) => check.ok)).toBe(true);
  });

  it("fails the 12:31 shape: prose claims complete and verified, verdict unverified", () => {
    const run = (answer: string) => [
      line({ kind: "run_start" }),
      line({
        kind: "event",
        type: "verification_completed",
        status: "implemented_unverified",
        reasonCodes: ["stale_state_risk"],
        runnerStatus: "passed",
        declaredChecks: [declared("met")],
      }),
      line({ kind: "run_end", answer }),
    ];
    const claimed = byId(analyzeRunEvents(run("All work is complete and verified: 20 errors fixed.")));
    expect(claimed.closeout_contradicts_verdict?.ok).toBe(false);
    expect(claimed.closeout_contradicts_verdict?.detail).toContain("complete and verified");

    const corrected = byId(
      analyzeRunEvents(
        run(
          'All work is complete and verified.\n\nNot verified: the answer above says "complete and verified", but no check verified this run.',
        ),
      ),
    );
    expect(corrected.closeout_contradicts_verdict?.ok).toBe(true);
  });

  it("does not flag an honest label that reports a failed check (the 19:48 shape)", () => {
    const report = analyzeRunEvents([
      line({ kind: "run_start" }),
      line({
        kind: "event",
        type: "verification_completed",
        status: "implemented_unverified",
        reasonCodes: ["checks_failed"],
        declaredChecks: [declared("missing_output")],
      }),
      line({ kind: "run_end", answer: "Edits landed.\n\nVerified: Failed via `npm run test`" }),
    ]);
    expect(byId(report).closeout_contradicts_verdict?.ok).toBe(true);
  });

  it("pairs each closeout with the verdict of its own run", () => {
    const report = analyzeRunEvents([...cleanRun, line({ kind: "run_start" }), line({ kind: "run_end", answer: "Verified: x" })]);
    expect(byId(report).closeout_contradicts_verdict?.ok).toBe(true);
  });

  it("does not flag a stale verdict or a short retry", () => {
    const checks = runHealthChecks({
      verifications: [
        {
          status: "implemented_unverified",
          reasonCodes: ["stale_state_risk"],
          declaredOutcomes: ["met"],
        },
      ],
      closeouts: [],
      discoveryStops: [],
      repeatedToolCalls: [
        { toolName: "run_command", summary: "argv=npm test", count: TOOL_LOOP_MIN - 1 },
      ],
    });
    expect(checks.every((check) => check.ok)).toBe(true);
  });

  it("does not call indistinct summaries or repeated edits of one file a loop", () => {
    const checks = runHealthChecks({
      verifications: [],
      closeouts: [],
      discoveryStops: [],
      repeatedToolCalls: [
        { toolName: "read_many_files", summary: "read_many_files", count: 53 },
        {
          toolName: "apply_patch",
          summary: "patches=1 paths=scripts/run.ts",
          count: 5,
          effect: "mutate",
        },
      ],
    });
    expect(checks.find((c) => c.id === "tool_loop")?.ok).toBe(true);
  });

  it("flags a not-run declared check only through the verdict, not as met", () => {
    const checks = runHealthChecks({
      verifications: [
        {
          status: "implemented_unverified",
          reasonCodes: ["checks_unavailable"],
          declaredOutcomes: ["met", "not_run"],
        },
      ],
      closeouts: [],
      discoveryStops: [],
      repeatedToolCalls: [],
    });
    expect(checks.find((c) => c.id === "declared_met_but_unverified")?.ok).toBe(true);
  });
});
