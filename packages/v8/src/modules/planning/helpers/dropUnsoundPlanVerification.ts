import type {
  PlanArtifact,
  PlanStep,
  PlanningParsedInput,
} from "../contracts";
import { demoteExternalRuntimeVerify } from "./demoteExternalRuntimeVerify";
import { isHollowVerificationCommand } from "./hollowVerificationCommand";
import { isNonTerminatingCommand } from "./nonTerminatingCommand";

const PACKAGE_WIDE_TYPECHECK =
  /(?:^|\s)(?:npx\s+)?(?:tsc(?:\s+--noEmit)?|(?:pnpm|npm|yarn|bun)(?:\s+run)?\s+typecheck)\b/i;
const TEST_COMMAND = /\b(?:test|vitest|jest|mocha|node\s+--test)\b/i;
const MISSING_REPORT_COMMAND =
  /\b(?:rerun-failed|last-failures|failed-tests)\b/i;
const GENERATED_REPORT =
  /(?:reports\/[^\s"'`]+|last-failures\.json|failed-tests\.json)/i;

/**
 * Drop verify commands that cannot prove this change: package-wide checks
 * that already fail on untouched files, missing-report expectations that sit
 * after a declared command that writes that report, and live browser/device
 * suites when another runnable Verify check exists (moved to manual QA).
 */
export function dropUnsoundPlanVerification(
  plan: PlanArtifact,
  input: PlanningParsedInput,
): PlanArtifact {
  const touched = planTouchedPaths(plan);
  const dropTypecheck = leftoverPackageWideTypecheck(input, touched);
  const writers = collectReportWriters(plan, input);
  let seenWriter = false;
  const phases = plan.phases.map((phase) => {
    const kept: PlanStep[] = [];
    const emptied: PlanStep[] = [];
    for (const step of phase.steps) {
      const command = step.verification?.trim();
      if (command && TEST_COMMAND.test(command)) seenWriter = true;
      if (command && writers.has(normalizeCommand(command))) seenWriter = true;
      let rewritten = rewriteVerifyStep(step, {
        dropTypecheck,
        dropMissingReport: seenWriter,
      });
      const commandAfter = rewritten.verification?.trim();
      if (
        commandAfter &&
        (isHollowVerificationCommand(commandAfter) ||
          isNonTerminatingCommand(commandAfter))
      ) {
        rewritten = stripVerifyCommand(rewritten);
      }
      // A Verify row whose only command was removed has nothing left to run.
      if (isVerifyPhase(phase) && command && !rewritten.verification?.trim()) {
        emptied.push(rewritten);
        continue;
      }
      kept.push(rewritten);
    }
    // A phase keeps at least one row; schema requires a non-empty step list.
    return { ...phase, steps: kept.length > 0 ? kept : emptied.slice(0, 1) };
  });
  const commands = plan.verification.commands.filter((command) => {
    if (isHollowVerificationCommand(command)) return false;
    if (isNonTerminatingCommand(command)) return false;
    if (dropTypecheck && PACKAGE_WIDE_TYPECHECK.test(command)) return false;
    if (
      MISSING_REPORT_COMMAND.test(command) &&
      writers.size > 0 &&
      earlierWriterExists(plan, command)
    ) {
      return false;
    }
    return true;
  });
  return demoteExternalRuntimeVerify(
    {
      ...plan,
      phases,
      verification: {
        ...plan.verification,
        commands,
      },
    },
    input,
    isVerifyPhase,
  );
}

function rewriteVerifyStep(
  step: PlanStep,
  flags: { dropTypecheck: boolean; dropMissingReport: boolean },
): PlanStep {
  const command = step.verification?.trim();
  if (!command) return step;
  if (flags.dropTypecheck && PACKAGE_WIDE_TYPECHECK.test(command)) {
    return stripVerifyCommand(step);
  }
  if (
    flags.dropMissingReport &&
    MISSING_REPORT_COMMAND.test(command) &&
    expectsMissingReport(step)
  ) {
    return {
      ...stripVerifyCommand(step),
      expectedExit: undefined,
      expectOutput: undefined,
    };
  }
  return step;
}

function isVerifyPhase(phase: PlanArtifact["phases"][number]): boolean {
  return phase.id === "phase-verify" || /^verify\b/i.test(phase.name.trim());
}

function stripVerifyCommand(step: PlanStep): PlanStep {
  const {
    verification: _verification,
    expectedExit: _expectedExit,
    expectOutput: _expectOutput,
    ...rest
  } = step;
  return rest;
}

function leftoverPackageWideTypecheck(
  input: PlanningParsedInput,
  touched: ReadonlySet<string>,
): boolean {
  const evidence = input.buildEvidence;
  if (!evidence?.failedChecks?.some((check) => /typecheck|tsc/i.test(check))) {
    return false;
  }
  const paths = (evidence.diagnostics ?? [])
    .map((item) => item.path?.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase())
    .filter((path): path is string => Boolean(path));
  if (paths.length === 0) return false;
  return paths.every((path) => !touched.has(path));
}

function planTouchedPaths(plan: PlanArtifact): Set<string> {
  const paths = new Set<string>();
  for (const phase of plan.phases) {
    for (const step of phase.steps) {
      for (const path of [...(step.write ?? []), ...step.targetRefs]) {
        paths.add(path.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase());
      }
    }
  }
  return paths;
}

function collectReportWriters(
  plan: PlanArtifact,
  input: PlanningParsedInput,
): Set<string> {
  const reports = generatedReportPaths(input);
  const writers = new Set<string>();
  if (reports.length === 0) return writers;
  for (const command of declaredCommands(plan)) {
    if (TEST_COMMAND.test(command)) writers.add(normalizeCommand(command));
  }
  return writers;
}

function generatedReportPaths(input: PlanningParsedInput): string[] {
  const found = new Set<string>();
  for (const file of input.discoveryBrief?.filesRead ?? []) {
    const excerpt = file.excerpt ?? "";
    for (const match of excerpt.matchAll(new RegExp(GENERATED_REPORT, "gi"))) {
      found.add(match[0]!.toLowerCase());
    }
  }
  for (const listing of input.discoveryBrief?.listings ?? []) {
    for (const entry of listing.entries) {
      if (GENERATED_REPORT.test(entry) || GENERATED_REPORT.test(`${listing.path}/${entry}`)) {
        found.add(entry.toLowerCase());
      }
    }
  }
  for (const fact of input.discoveryBrief?.observedFacts ?? []) {
    const match = fact.match(GENERATED_REPORT);
    if (match) found.add(match[0]!.toLowerCase());
  }
  return [...found];
}

function declaredCommands(plan: PlanArtifact): string[] {
  return [
    ...plan.verification.commands,
    ...plan.phases.flatMap((phase) =>
      phase.steps
        .map((step) => step.verification?.trim() ?? "")
        .filter(Boolean),
    ),
  ];
}

function earlierWriterExists(plan: PlanArtifact, command: string): boolean {
  const target = normalizeCommand(command);
  for (const declared of declaredCommands(plan)) {
    const key = normalizeCommand(declared);
    if (key === target) return false;
    if (TEST_COMMAND.test(declared)) return true;
  }
  return false;
}

function expectsMissingReport(step: PlanStep): boolean {
  if (step.expectedExit === 1) return true;
  const expectOutput = step.expectOutput?.toLowerCase() ?? "";
  return /\b(?:missing|enoent|no such file|not found)\b/.test(expectOutput);
}

function normalizeCommand(command: string): string {
  return command.trim().replace(/\s+/g, " ").toLowerCase();
}
