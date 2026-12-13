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
import { commandLineSatisfies, normalizeCommandLine } from "./VerifyEvidence";

export interface RecordedCommandRun {
  /** Command line as executed (argv joined or raw command string). */
  commandLine: string;
  exitCode: number;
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
    const passing = input.commandRuns.filter((run) => run.exitCode === 0);
    const claimed = claim.verifiedBy
      ? normalizeCommandLine(claim.verifiedBy)
      : undefined;
    const matches = passing.some(
      (run) =>
        (item.verify !== undefined &&
          commandLineSatisfies(run.commandLine, item.verify)) ||
        (claimed !== undefined &&
          normalizeCommandLine(run.commandLine) === claimed),
    );
    return matches
      ? {
          accepted: true,
          reasonCode: "outcome_accepted",
          remainingPaths: [],
          acceptedUnchanged: [],
        }
      : reject("outcome_rejected_verify_missing");
  }

  const targets = declaredTargets(item);
  const accepted: PhaseUnchangedDeclaration[] = [];
  for (const declaration of claim.unchanged ?? []) {
    if (!targets.some((target) => taskPathsMatch(target, declaration.path))) {
      return reject("outcome_rejected_unchanged_out_of_scope", [
        declaration.path,
      ]);
    }
    if (!pathInspected(declaration.path, input.readPaths)) {
      return reject("outcome_rejected_unchanged_unread", [declaration.path]);
    }
    accepted.push(declaration);
  }

  if (targets.length === 0) {
    return input.mutations.length > 0
      ? {
          accepted: true,
          reasonCode: "outcome_accepted",
          remainingPaths: [],
          acceptedUnchanged: accepted,
        }
      : reject("outcome_rejected_no_evidence");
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
