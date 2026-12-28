import type {
  VerificationCheckResult,
  VerificationDiagnostic,
} from "../contracts";
import type { DiscoveredCheckCandidate } from "./discovery";

const SUMMARY_MESSAGE_CHARS = 160;
const SUMMARY_PATHS = 5;

/**
 * A diagnostics read succeeds as a tool call whatever it finds, so its
 * outcome is judged on content:
 * - `failed` when it reports an error that is not in the baseline;
 * - `unavailable` when every requested file is outside what the host
 *   analyzes (`uncheckedPaths`), because an empty list then proves nothing;
 * - otherwise unchanged, with unanalyzed files named in the summary.
 *
 * `diagnostics` must be the normalized, baseline-filtered set.
 */
export function judgeDiagnosticsChecks(params: {
  checks: readonly VerificationCheckResult[];
  candidates: readonly DiscoveredCheckCandidate[];
  toolOutputs: ReadonlyMap<string, unknown>;
  diagnostics: readonly VerificationDiagnostic[];
}): VerificationCheckResult[] {
  return params.checks.map((check) => {
    if (check.kind !== "diagnostics" || check.outcome !== "passed") {
      return check;
    }

    const errors = params.diagnostics.filter(
      (diagnostic) =>
        diagnostic.checkId === check.checkId && diagnostic.severity === "error",
    );
    if (errors.length > 0) {
      return {
        ...check,
        outcome: "failed",
        summary: `${check.label}: ${errors.length} new error(s). First: ${describe(errors[0]!)}`,
      };
    }

    const unchecked = check.toolCallId
      ? readUncheckedPaths(params.toolOutputs.get(check.toolCallId))
      : [];
    if (unchecked.length === 0) {
      return check;
    }
    const requested = requestedPaths(params.candidates, check.checkId);
    const notAnalyzed = listPaths(unchecked);
    if (requested.length > 0 && requested.every((path) => unchecked.includes(path))) {
      return {
        ...check,
        outcome: "unavailable",
        summary: `${check.label}: no diagnostics provider analyzes ${notAnalyzed}.`,
      };
    }
    return {
      ...check,
      summary: `${check.summary} Not analyzed: ${notAnalyzed}.`,
    };
  });
}

function describe(diagnostic: VerificationDiagnostic): string {
  const location =
    diagnostic.startLine !== undefined
      ? `${diagnostic.path}:${diagnostic.startLine}`
      : diagnostic.path;
  const message =
    diagnostic.message.length > SUMMARY_MESSAGE_CHARS
      ? `${diagnostic.message.slice(0, SUMMARY_MESSAGE_CHARS)}…`
      : diagnostic.message;
  return `${location} ${message}`;
}

function readUncheckedPaths(output: unknown): string[] {
  if (!output || typeof output !== "object") return [];
  const value = (output as { uncheckedPaths?: unknown }).uncheckedPaths;
  return Array.isArray(value)
    ? value.filter((path): path is string => typeof path === "string")
    : [];
}

function requestedPaths(
  candidates: readonly DiscoveredCheckCandidate[],
  checkId: string,
): string[] {
  const args = candidates.find((candidate) => candidate.checkId === checkId)
    ?.toolArguments as { paths?: unknown } | undefined;
  return Array.isArray(args?.paths)
    ? args.paths.filter((path): path is string => typeof path === "string")
    : [];
}

function listPaths(paths: readonly string[]): string {
  const shown = paths.slice(0, SUMMARY_PATHS).join(", ");
  return paths.length > SUMMARY_PATHS
    ? `${shown} and ${paths.length - SUMMARY_PATHS} more`
    : shown;
}
