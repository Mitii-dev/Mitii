import type { TaskItem } from "../contracts";
import {
  mergeMutationEvidence,
  mutationsFromChangedPaths,
  writeTargetSatisfiedByMutations,
  type MutationEvidence,
} from "./MutationEvidence";

export type TaskEvidenceKind = "writes" | "verify" | "edits";

export interface BindTaskEvidenceInput {
  item: TaskItem;
  /** Prefer typed mutations from tool adapters. */
  mutations?: readonly MutationEvidence[];
  changedPaths?: readonly string[];
  verifyPassed?: boolean;
  verifyUnavailable?: boolean;
  blocked?: boolean;
  editsLanded?: boolean;
  writtenPaths?: readonly string[];
  /** Files already written earlier in this campaign. */
  priorPaths?: readonly string[];
  /** Mutations already recorded earlier in this campaign / turn. */
  priorMutations?: readonly MutationEvidence[];
  /**
   * An agent-reported outcome the engine already validated against evidence
   * (see `evaluatePhaseOutcome`). Settles without a fresh this-turn mutation.
   */
  outcomeAccepted?: boolean;
}

export interface BindTaskEvidenceResult {
  settled: boolean;
  reasonCode: string;
}

/**
 * A row settles on verification evidence only when the plan says so
 * (`settleOn`) or it declares a verify command and no files to change.
 * Titles and prose never decide this.
 */
function isVerifyTask(item: TaskItem): boolean {
  if (item.settleOn === "verify") return true;
  if (item.settleOn === "writes") return false;
  return Boolean(item.verify) && !(item.write && item.write.length > 0);
}

/**
 * Files this row must change — the write list is authoritative.
 * Scope / mustRead paths never belong here (derive keeps them out).
 */
function requiredWriteTargets(item: TaskItem): string[] {
  return (item.write ?? []).map((path) => path.trim()).filter(Boolean);
}

function collectMutations(input: BindTaskEvidenceInput): MutationEvidence[] {
  return mergeMutationEvidence(
    input.priorMutations,
    input.mutations,
    mutationsFromChangedPaths(input.changedPaths),
    mutationsFromChangedPaths(input.writtenPaths),
    mutationsFromChangedPaths(input.priorPaths),
  );
}

/** True when the row settles from verification evidence rather than writes. */
export function taskNeedsVerifyEvidence(item: TaskItem): boolean {
  return isVerifyTask(item);
}

/**
 * Evidence decides whether the active task may end.
 * Blocked work stays incomplete.
 */
export function bindTaskEvidence(
  input: BindTaskEvidenceInput,
): BindTaskEvidenceResult {
  if (input.blocked || input.item.status === "blocked") {
    return { settled: false, reasonCode: "task_evidence_blocked" };
  }
  if (input.item.status === "done" || input.item.status === "skipped") {
    return { settled: false, reasonCode: "task_evidence_already_terminal" };
  }

  if (input.outcomeAccepted) {
    return { settled: true, reasonCode: "task_evidence_outcome" };
  }

  if (isVerifyTask(input.item)) {
    if (input.verifyPassed || input.verifyUnavailable) {
      return { settled: true, reasonCode: "task_evidence_verify" };
    }
    return { settled: false, reasonCode: "task_evidence_verify_open" };
  }

  const mutations = collectMutations(input);
  const thisTurn = mergeMutationEvidence(
    input.mutations,
    mutationsFromChangedPaths(input.changedPaths),
    mutationsFromChangedPaths(input.writtenPaths),
  );

  if (
    (input.item.write && input.item.write.length > 0) ||
    (input.item.likelyModify && input.item.likelyModify.length > 0)
  ) {
    const writes = requiredWriteTargets(input.item);
    const writeMatch =
      writes.length > 0 &&
      thisTurn.length > 0 &&
      writes.every((target) =>
        writeTargetSatisfiedByMutations(target, mutations),
      ) &&
      writes.some((target) =>
        writeTargetSatisfiedByMutations(target, thisTurn),
      );
    const likely = (input.item.likelyModify ?? [])
      .map((path) => path.trim())
      .filter(Boolean);
    const likelyMatch =
      likely.length > 0 &&
      thisTurn.length > 0 &&
      likely.some((target) =>
        writeTargetSatisfiedByMutations(target, thisTurn),
      );
    if (writeMatch || likelyMatch) {
      return { settled: true, reasonCode: "task_evidence_writes" };
    }
    return { settled: false, reasonCode: "task_evidence_writes_open" };
  }

  if (input.editsLanded && thisTurn.length > 0) {
    return { settled: true, reasonCode: "task_evidence_edits" };
  }
  return { settled: false, reasonCode: "task_evidence_open" };
}

export type { MutationEvidence };
