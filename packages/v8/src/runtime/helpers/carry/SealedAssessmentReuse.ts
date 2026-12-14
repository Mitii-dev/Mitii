/**
 * A resume that proceeds with the suspended run's own ask (approve / continue,
 * no new text) must not re-open the direction ballot: the ask, its size and its
 * risk were already judged and sealed. Re-asking costs a model call and can
 * flip the run's route mid-campaign.
 */

import type { StoreSnapshot } from "../store/StoreSnapshot";

export const REUSE_SEALED_ASSESSMENT_SLICE = "reuseSealedAssessment" as const;
const ASSESSMENT_SLICE = "assessment" as const;

type StoreLike = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

/** Flag a hydrate snapshot so the next assess step reuses its sealed ballot. */
export function markSealedAssessmentReuse(
  snapshot: StoreSnapshot | undefined,
): StoreSnapshot | undefined {
  if (!snapshot || snapshot.slices[ASSESSMENT_SLICE] == null) return snapshot;
  return {
    ...snapshot,
    slices: { ...snapshot.slices, [REUSE_SEALED_ASSESSMENT_SLICE]: true },
  };
}

/**
 * One-shot: returns the sealed assessment when the resume flagged reuse, and
 * clears the flag so later turns judge new asks normally.
 */
export function takeSealedAssessment<T>(store: StoreLike): T | undefined {
  if (store.getSlice<boolean>(REUSE_SEALED_ASSESSMENT_SLICE) !== true) {
    return undefined;
  }
  store.setSlice(REUSE_SEALED_ASSESSMENT_SLICE, false);
  return store.getSlice<T>(ASSESSMENT_SLICE);
}
