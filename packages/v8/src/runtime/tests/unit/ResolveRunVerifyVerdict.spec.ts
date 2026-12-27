import { describe, expect, it } from "vitest";

import {
  agentOutcomeFromVerifyFlags,
  resolveRunVerifyVerdict,
  type RunVerifyVerdictInput,
} from "../../helpers/verify/ResolveRunVerifyVerdict";

type Row = [
  label: string,
  input: RunVerifyVerdictInput,
  status: string,
  reason: string,
  closeout: string,
];

const ROWS: Row[] = [
  ["runner passed", { runnerStatus: "passed" }, "verified_success", "checks_passed", "passed"],
  ["declared pass, runner skipped", { runnerStatus: "skipped", agentOutcome: "passed" }, "verified_success", "checks_passed", "passed"],
  ["declared pass, no runner", { agentOutcome: "passed" }, "verified_success", "checks_passed", "passed"],
  ["runner failed", { runnerStatus: "failed" }, "implemented_unverified", "checks_failed", "failed"],
  ["runner blocked", { runnerStatus: "blocked" }, "implemented_unverified", "checks_failed", "failed"],
  ["runner repair_requested", { runnerStatus: "repair_requested" }, "implemented_unverified", "checks_failed", "failed"],
  ["runner repair_capped", { runnerStatus: "repair_capped" }, "implemented_unverified", "checks_failed", "failed"],
  ["repair_requested beats declared pass", { runnerStatus: "repair_requested", agentOutcome: "passed" }, "implemented_unverified", "checks_failed", "failed"],
  ["agent failure beats runner pass", { runnerStatus: "passed", agentOutcome: "failed" }, "implemented_unverified", "checks_failed", "failed"],
  ["environment-limited", { runnerStatus: "skipped", agentOutcome: "could_not_run" }, "implemented_unverified", "checks_unavailable", "environment_limited"],
  ["declared never ran", { runnerStatus: "passed", agentOutcome: "not_run" }, "implemented_unverified", "checks_unavailable", "unverified"],
  ["stale after mutate", { runnerStatus: "passed", agentOutcome: "passed", invalidated: true }, "implemented_unverified", "stale_state_risk", "unverified"],
  ["hollow inline pass", { runnerStatus: "passed", hollowInline: true }, "implemented_unverified", "checks_unavailable", "unverified"],
  ["runner unavailable", { runnerStatus: "unavailable" }, "implemented_unverified", "checks_unavailable", "unverified"],
  ["runner skipped", { runnerStatus: "skipped" }, "implemented_unverified", "verification_not_required", "unverified"],
  ["nothing at all", {}, "implemented_unverified", "no_applicable_checks", "unverified"],
];

describe("resolveRunVerifyVerdict", () => {
  it.each(ROWS)("%s", (_label, input, status, reason, closeout) => {
    const verdict = resolveRunVerifyVerdict(input);
    expect(verdict.status).toBe(status);
    expect(verdict.reasonCodes).toEqual([reason]);
    expect(verdict.closeoutOutcome).toBe(closeout);
  });

  it("marks a declared stand-in only when the runner did not pass", () => {
    expect(
      resolveRunVerifyVerdict({ runnerStatus: "skipped", agentOutcome: "passed" })
        .declaredStandIn,
    ).toBe(true);
    expect(
      resolveRunVerifyVerdict({ runnerStatus: "passed", agentOutcome: "passed" })
        .declaredStandIn,
    ).toBe(false);
  });

  it("never labels a repair status as no_applicable_checks", () => {
    for (const runnerStatus of ["repair_requested", "repair_capped"]) {
      expect(resolveRunVerifyVerdict({ runnerStatus }).reasonCodes).not.toContain(
        "no_applicable_checks",
      );
    }
  });
});

describe("agentOutcomeFromVerifyFlags", () => {
  it("ranks failed, environment, not-run, then passed", () => {
    expect(agentOutcomeFromVerifyFlags({ agentVerifyFailed: true, agentVerifyPassed: true })).toBe("failed");
    expect(
      agentOutcomeFromVerifyFlags({ agentVerifyEnvironmentLimited: true, agentVerifyUnavailable: true }),
    ).toBe("could_not_run");
    expect(agentOutcomeFromVerifyFlags({ agentVerifyUnavailable: true })).toBe("not_run");
    expect(agentOutcomeFromVerifyFlags({ agentVerifyPassed: true })).toBe("passed");
    expect(agentOutcomeFromVerifyFlags({})).toBeUndefined();
  });
});
