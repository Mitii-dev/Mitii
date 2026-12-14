import type { ActiveTaskEvidence, EvidenceStore } from "../task/ActiveTaskEvidence";

/** Store slice tracking consecutive identical rejections of one phase. */
export const PHASE_OUTCOME_STALL_SLICE = "phaseOutcomeStall" as const;

/** Rejections with no new evidence in between before the phase is blocked. */
export const PHASE_OUTCOME_STALL_LIMIT = 3;

export interface PhaseOutcomeStallRecord {
  taskId: string;
  reasonCode: string;
  /** Fingerprint of the evidence the rejected claims were judged against. */
  evidenceKey: string;
  count: number;
}

export interface PhaseOutcomeStallVerdict {
  count: number;
  /** True once the same rejection repeated with no new evidence. */
  stalled: boolean;
}

/** Stable fingerprint of everything a claim can be judged against. */
export function fingerprintTaskEvidence(evidence: ActiveTaskEvidence): string {
  const text = JSON.stringify([
    evidence.read ?? [],
    evidence.written ?? [],
    evidence.mutations ?? [],
    evidence.commands ?? [],
  ]);
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
  }
  return `${text.length}:${hash.toString(16)}`;
}

/**
 * Count a rejected outcome claim. Repeating the same rejection while nothing
 * new was read, written, or run cannot change the answer, so the caller stops
 * spending model turns on it.
 */
export function trackOutcomeRejection(input: {
  store: EvidenceStore;
  taskId: string;
  reasonCode: string;
  evidence: ActiveTaskEvidence;
}): PhaseOutcomeStallVerdict {
  const evidenceKey = fingerprintTaskEvidence(input.evidence);
  const prior = input.store.getSlice<PhaseOutcomeStallRecord>(
    PHASE_OUTCOME_STALL_SLICE,
  );
  const repeated =
    prior !== undefined &&
    prior.taskId === input.taskId &&
    prior.reasonCode === input.reasonCode &&
    prior.evidenceKey === evidenceKey;
  const count = repeated ? prior.count + 1 : 1;
  input.store.setSlice(PHASE_OUTCOME_STALL_SLICE, {
    taskId: input.taskId,
    reasonCode: input.reasonCode,
    evidenceKey,
    count,
  } satisfies PhaseOutcomeStallRecord);
  return { count, stalled: count >= PHASE_OUTCOME_STALL_LIMIT };
}

/** Forget rejection history once a claim is accepted or the phase changes. */
export function clearOutcomeStall(store: EvidenceStore): void {
  store.setSlice(PHASE_OUTCOME_STALL_SLICE, undefined);
}
