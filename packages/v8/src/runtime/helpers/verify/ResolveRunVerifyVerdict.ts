/**
 * The single verify verdict for a run. The `verification_completed` event and
 * the closeout's "Verified" line both read it, so they cannot disagree.
 *
 * Policy:
 * - A changed-after-verify run is stale, never verified.
 * - A failing declared command, or a runner that reported a failure or asked
 *   for repair, is a failure.
 * - Declared commands that could not run (environment) are environment-limited;
 *   declared commands that never ran leave the run unverified.
 * - A runner pass, or declared commands passing while the runner reported
 *   neither a pass nor a failure, is verified.
 */

export type RunVerifyStatus = "verified_success" | "implemented_unverified";

export type RunVerifyReasonCode =
  | "checks_passed"
  | "checks_failed"
  | "checks_unavailable"
  | "stale_state_risk"
  | "verification_not_required"
  | "no_applicable_checks";

export type CloseoutVerifyOutcome =
  | "passed"
  | "failed"
  | "environment_limited"
  | "unverified";

export type RunVerifyVerdict = {
  status: RunVerifyStatus;
  reasonCodes: RunVerifyReasonCode[];
  closeoutOutcome: CloseoutVerifyOutcome;
  /** Declared commands stood in for a runner that had nothing to report. */
  declaredStandIn: boolean;
};

/** Declared-command evidence; `not_run` means declared commands never ran. */
export type RunVerifyAgentOutcome =
  | "passed"
  | "failed"
  | "could_not_run"
  | "not_run";

export type RunVerifyVerdictInput = {
  runnerStatus?: string;
  agentOutcome?: RunVerifyAgentOutcome;
  /** Workspace changed after verification ran. */
  invalidated?: boolean;
  /** Runner was an inline stub that ran no checks. */
  hollowInline?: boolean;
};

const RUNNER_FAILURE_STATUSES = new Set([
  "failed",
  "blocked",
  "repair_requested",
  "repair_capped",
]);

/** The finish scorer's declared-command flags as one outcome. */
export function agentOutcomeFromVerifyFlags(flags: {
  agentVerifyFailed?: boolean;
  agentVerifyEnvironmentLimited?: boolean;
  agentVerifyUnavailable?: boolean;
  agentVerifyPassed?: boolean;
}): RunVerifyAgentOutcome | undefined {
  if (flags.agentVerifyFailed) return "failed";
  if (flags.agentVerifyEnvironmentLimited) return "could_not_run";
  if (flags.agentVerifyUnavailable) return "not_run";
  if (flags.agentVerifyPassed) return "passed";
  return undefined;
}

export function isRunnerFailureStatus(status: string | undefined): boolean {
  return status !== undefined && RUNNER_FAILURE_STATUSES.has(status);
}

export function resolveRunVerifyVerdict(
  input: RunVerifyVerdictInput,
): RunVerifyVerdict {
  const unverified = (
    reason: RunVerifyReasonCode,
    closeoutOutcome: CloseoutVerifyOutcome,
  ): RunVerifyVerdict => ({
    status: "implemented_unverified",
    reasonCodes: [reason],
    closeoutOutcome,
    declaredStandIn: false,
  });

  if (input.invalidated) return unverified("stale_state_risk", "unverified");
  if (input.agentOutcome === "failed") return unverified("checks_failed", "failed");
  if (isRunnerFailureStatus(input.runnerStatus)) {
    return unverified("checks_failed", "failed");
  }
  if (input.agentOutcome === "could_not_run") {
    return unverified("checks_unavailable", "environment_limited");
  }
  if (input.agentOutcome === "not_run") {
    return unverified("checks_unavailable", "unverified");
  }

  const runnerPassed = input.runnerStatus === "passed" && !input.hollowInline;
  if (runnerPassed || input.agentOutcome === "passed") {
    return {
      status: "verified_success",
      reasonCodes: ["checks_passed"],
      closeoutOutcome: "passed",
      declaredStandIn: !runnerPassed,
    };
  }

  if (input.runnerStatus === "unavailable" || input.hollowInline) {
    return unverified("checks_unavailable", "unverified");
  }
  if (input.runnerStatus === "skipped") {
    return unverified("verification_not_required", "unverified");
  }
  return unverified("no_applicable_checks", "unverified");
}
