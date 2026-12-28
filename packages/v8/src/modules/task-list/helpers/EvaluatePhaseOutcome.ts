import type {
  PhaseOutcomeClaim,
  PhaseOutcomeVerdict,
  PhaseUnchangedDeclaration,
} from "../contracts/output/PhaseOutcome";
import type { TaskItem } from "../contracts";
import {
  writeTargetSatisfiedByMutations,
  type MutationEvidence,
} from "./MutationEvidence";
import { normalizeTaskPath, taskPathsMatch } from "./SerializeTaskBrief";
import { taskNeedsVerifyEvidence } from "./BindTaskEvidence";
import {
  commandLinesEquivalent,
  latestDeclaredRun,
  verifyRunMeetsExpectation,
} from "./VerifyEvidence";

export interface RecordedCommandRun {
  /** Command line as executed (argv joined or raw command string). */
  commandLine: string;
  /**
   * The program the command line really ran when it was an interpreter
   * wrapper (`bash -c "…"`); unset when identical to `commandLine`.
   */
  programLine?: string;
  /** Exit status; `null` when the run was stopped before it exited (time limit). */
  exitCode: number | null;
  /**
   * The run came from a program-execution tool, so it may have changed the
   * workspace. Read-only inspection commands leave this unset.
   */
  mayChangeWorkspace?: boolean;
  /**
   * The run failed because its environment refused an operation (the OS
   * refusal line). Distinguishes "cannot be verified here" from "failed".
   */
  environmentDenied?: string;
  /** Short stdout/stderr excerpt used to check a declared expectOutput. */
  outputExcerpt?: string;
}

export interface EvaluatePhaseOutcomeInput {
  item: TaskItem;
  claim: PhaseOutcomeClaim;
  /** Mutations recorded for this campaign (earlier phases included). */
  mutations: readonly MutationEvidence[];
  /** Paths inspected through read-type tools while this row was active. */
  readPaths: readonly string[];
  /** Command runs recorded while this row was active. */
  commandRuns: readonly RecordedCommandRun[];
}

function declaredTargets(item: TaskItem): string[] {
  const write = (item.write ?? []).map((p) => p.trim()).filter(Boolean);
  if (write.length > 0) return write;
  return (item.likelyModify ?? []).map((p) => p.trim()).filter(Boolean);
}

/** Declared write targets not yet covered by mutation evidence. */
export function remainingWriteTargets(input: {
  item: TaskItem;
  mutations: readonly MutationEvidence[];
}): string[] {
  return declaredTargets(input.item).filter(
    (target) => !writeTargetSatisfiedByMutations(target, input.mutations),
  );
}

/** True when a read covers the path itself, an ancestor, or something under it. */
function pathInspected(path: string, readPaths: readonly string[]): boolean {
  const target = normalizeTaskPath(path).toLowerCase();
  if (!target) return false;
  return readPaths.some((raw) => {
    const read = normalizeTaskPath(raw).toLowerCase();
    if (!read) return false;
    return (
      taskPathsMatch(target, read) ||
      target.startsWith(`${read}/`) ||
      read.startsWith(`${target}/`)
    );
  });
}

/** Every way a run can be named: as typed, and as the program that ran. */
export function runLines(run: RecordedCommandRun): string[] {
  return run.programLine ? [run.commandLine, run.programLine] : [run.commandLine];
}

/**
 * The run that decides a verify row. A declared command is judged only by its
 * own latest run (the same rule finish scores by); runs of other commands are
 * extra evidence and never settle it. Without a declared command, the latest
 * recorded run equivalent to the command the agent names decides.
 */
function judgingVerifyRun(
  item: TaskItem,
  claim: PhaseOutcomeClaim,
  runs: readonly RecordedCommandRun[],
): RecordedCommandRun | undefined {
  if (item.verify !== undefined) {
    return latestDeclaredRun(runs, item.verify, runLines);
  }
  const claimed = claim.outcome === "complete" ? claim.verifiedBy : undefined;
  if (claimed === undefined) return undefined;
  for (let index = runs.length - 1; index >= 0; index -= 1) {
    const run = runs[index]!;
    if (runLines(run).some((line) => commandLinesEquivalent(line, claimed))) return run;
  }
  return undefined;
}

function hasPassingProcessRun(runs: readonly RecordedCommandRun[]): boolean {
  return runs.some((run) => run.exitCode === 0 && run.mayChangeWorkspace === true);
}

function reject(
  reasonCode: PhaseOutcomeVerdict["reasonCode"],
  remainingPaths: string[] = [],
): PhaseOutcomeVerdict {
  return { accepted: false, reasonCode, remainingPaths, acceptedUnchanged: [] };
}

/**
 * Decide whether an agent-reported outcome is backed by evidence.
 * Pure: complete needs mutation evidence, an inspected no-change declaration,
 * or a passing recorded command — never the claim text alone.
 */
export function evaluatePhaseOutcome(
  input: EvaluatePhaseOutcomeInput,
): PhaseOutcomeVerdict {
  const { item, claim } = input;
  if (item.status !== "active") {
    return reject("outcome_rejected_no_active_task");
  }
  if (claim.outcome === "blocked") {
    return {
      accepted: true,
      reasonCode: "blocked_recorded",
      remainingPaths: [],
      acceptedUnchanged: [],
    };
  }

  if (taskNeedsVerifyEvidence(item)) {
    const judged = judgingVerifyRun(item, claim, input.commandRuns);
    if (
      judged &&
      judged.environmentDenied === undefined &&
      verifyRunMeetsExpectation({
        exitCode: judged.exitCode,
        outputExcerpt: judged.outputExcerpt,
        expectedExit: item.expectedExit,
        expectOutput: item.expectOutput,
      })
    ) {
      return {
        accepted: true,
        reasonCode: "outcome_accepted",
        remainingPaths: [],
        acceptedUnchanged: [],
      };
    }
    // The command ran but its environment refused it: retrying cannot help.
    if (judged?.environmentDenied !== undefined) {
      return reject("outcome_rejected_environment_limited");
    }
    // It never exited within the time limit: the same line will not either.
    if (judged?.exitCode === null) {
      return reject("outcome_rejected_verify_timed_out");
    }
    return reject("outcome_rejected_verify_missing");
  }

  const targets = declaredTargets(item);
  const accepted: PhaseUnchangedDeclaration[] = [];
  // `unchanged` qualifies declared write targets; a phase without targets has
  // none to qualify, so the list is informational there.
  const unchangedClaims = targets.length > 0 ? (claim.unchanged ?? []) : [];
  for (const declaration of unchangedClaims) {
    if (!targets.some((target) => taskPathsMatch(target, declaration.path))) {
      return reject("outcome_rejected_unchanged_out_of_scope", [
        declaration.path,
      ]);
    }
    // A path the campaign already changed has mutation evidence, so an
    // unchanged declaration for it does not also need a separate read.
    if (
      !pathInspected(declaration.path, input.readPaths) &&
      !writeTargetSatisfiedByMutations(declaration.path, input.mutations)
    ) {
      return reject("outcome_rejected_unchanged_unread", [declaration.path]);
    }
    accepted.push(declaration);
  }

  if (targets.length === 0) {
    if (input.mutations.length > 0) {
      return {
        accepted: true,
        reasonCode: "outcome_accepted",
        remainingPaths: [],
        acceptedUnchanged: accepted,
      };
    }
    // The deliverable is an effect, not a file: a program that may change
    // the workspace ran to completion. Observation-only commands never count.
    if (hasPassingProcessRun(input.commandRuns)) {
      return {
        accepted: true,
        reasonCode: "outcome_accepted_command_evidence",
        remainingPaths: [],
        acceptedUnchanged: accepted,
      };
    }
    // A program ran but did not succeed: say so, so the fix is to correct and
    // rerun it or to report the failure, not to look for an edit to make.
    if (input.commandRuns.some((run) => run.mayChangeWorkspace === true)) {
      return reject("outcome_rejected_command_failed");
    }
    return reject("outcome_rejected_no_evidence");
  }

  const remaining = targets.filter(
    (target) =>
      !writeTargetSatisfiedByMutations(target, input.mutations) &&
      !accepted.some((declaration) =>
        taskPathsMatch(target, declaration.path),
      ),
  );
  if (remaining.length > 0) {
    return reject("outcome_rejected_writes_open", remaining);
  }
  return {
    accepted: true,
    reasonCode: "outcome_accepted",
    remainingPaths: [],
    acceptedUnchanged: accepted,
  };
}
