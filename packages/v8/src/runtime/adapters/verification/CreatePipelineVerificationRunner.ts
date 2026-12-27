import type {
  VerificationCheckResult,
  VerificationInput,
  VerificationPipeline,
} from "../../../modules/verification";
import {
  VERIFICATION_OUTCOME_CHECKS_MAX,
  VERIFICATION_OUTCOME_CHECK_SUMMARY_MAX,
  type VerificationOutcomeCheck,
} from "../../contracts/verify/VerificationOutcome";
import type {
  VerificationCheckKind,
  VerificationRequest,
} from "../../contracts/verify/VerificationRequest";
import type {
  RuntimeVerificationOutcome,
  RuntimeVerificationRunnerPort,
} from "../../ports/RuntimeVerificationRunnerPort";

export type VerificationInputFactory = (ctx: {
  runId: string;
  route?: string;
  request?: VerificationRequest;
}) => VerificationInput | undefined | Promise<VerificationInput | undefined>;

/**
 * Adapter: modules/verification VerificationPipeline → RuntimeVerificationRunnerPort.
 * When `buildInput` returns undefined, runner returns unavailable (host did not supply workspace/pin).
 */
export function createPipelineVerificationRunner(deps: {
  pipeline: VerificationPipeline;
  buildInput: VerificationInputFactory;
}): RuntimeVerificationRunnerPort {
  return {
    async run(input): Promise<RuntimeVerificationOutcome> {
      const request =
        "schemaVersion" in input
          ? (input as VerificationRequest)
          : undefined;
      const runId = "runId" in input ? input.runId : "run";
      const route = "route" in input ? input.route : undefined;

      const built = await deps.buildInput({
        runId,
        route,
        request,
      });
      if (!built) {
        return {
          status: "unavailable",
          reasonCodes: ["verification_runner_needs_input"],
        };
      }

      try {
        const result = await deps.pipeline.verify(built);
        const checks = toOutcomeChecks(result.checks);
        return {
          status: mapStatus(result.status),
          reasonCodes: [
            "verification_runner_pipeline",
            ...result.reasonCodes.slice(0, 8),
          ],
          checksRun: checks.length > 0 ? executedKinds(checks) : request?.checks,
          ...(checks.length > 0 ? { checks } : {}),
          summary: result.status,
        };
      } catch {
        return {
          status: "failed",
          reasonCodes: ["verification_runner_pipeline_failed"],
        };
      }
    },
  };
}

function toOutcomeChecks(
  checks: readonly VerificationCheckResult[],
): VerificationOutcomeCheck[] {
  return checks.slice(0, VERIFICATION_OUTCOME_CHECKS_MAX).map((check) => ({
    checkId: check.checkId.slice(0, 200),
    kind: check.kind,
    outcome: check.outcome,
    summary: check.summary.slice(0, VERIFICATION_OUTCOME_CHECK_SUMMARY_MAX),
  }));
}

const RUNTIME_KIND_BY_MODULE_KIND: Partial<Record<string, VerificationCheckKind>> = {
  diagnostics: "diagnostics",
  typecheck: "typecheck",
  lint: "lint",
  test: "tests",
  build: "build",
  diff_review: "diff_review",
};

const EXECUTED_OUTCOMES = new Set(["passed", "failed", "timed_out"]);

/** Request kinds whose checks actually executed (not skipped or unavailable). */
function executedKinds(checks: readonly VerificationOutcomeCheck[]): VerificationCheckKind[] {
  const kinds = new Set<VerificationCheckKind>();
  for (const check of checks) {
    const kind = RUNTIME_KIND_BY_MODULE_KIND[check.kind];
    if (kind && EXECUTED_OUTCOMES.has(check.outcome)) kinds.add(kind);
  }
  return [...kinds];
}

function mapStatus(
  status: string,
): RuntimeVerificationOutcome["status"] {
  if (status === "verified_success") return "passed";
  if (status === "blocked" || status === "cancelled") return "skipped";
  if (status === "implemented_unverified") return "passed";
  return "failed";
}
