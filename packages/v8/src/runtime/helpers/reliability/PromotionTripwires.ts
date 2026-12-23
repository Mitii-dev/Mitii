export const PROMOTION_TRIPWIRES = {
  distinctFilesEdited: 4,
  sameVerifyFailedTwice: 2,
  verifyRunsWithoutDrop: 2,
  modelCallSoftCapRatio: 0.4,
  contextWindowRatio: 0.6,
} as const;

export interface PromotionTripwireInput {
  planningDepth?: string;
  distinctFilesEdited: number;
  verifyCommandFailures: number;
  verifyErrorCounts: readonly number[];
  modelCalls: number;
  fastPathSoftCap: number;
  contextTokens: number;
  contextWindowTokens: number;
  finishAttemptedWithFailedVerify: boolean;
}

export function evaluatePromotionTripwires(
  input: PromotionTripwireInput,
): { fire: boolean; reason?: string } {
  if (input.planningDepth !== "none") {
    return { fire: false };
  }
  if (input.distinctFilesEdited >= PROMOTION_TRIPWIRES.distinctFilesEdited) {
    return { fire: true, reason: "tripwire_files_edited" };
  }
  if (input.verifyCommandFailures >= PROMOTION_TRIPWIRES.sameVerifyFailedTwice) {
    return { fire: true, reason: "tripwire_verify_failed_twice" };
  }
  if (errorCountNotFalling(input.verifyErrorCounts)) {
    return { fire: true, reason: "tripwire_errors_not_falling" };
  }
  if (
    input.fastPathSoftCap > 0 &&
    input.modelCalls / input.fastPathSoftCap >=
      PROMOTION_TRIPWIRES.modelCallSoftCapRatio
  ) {
    return { fire: true, reason: "tripwire_model_call_share" };
  }
  if (
    input.contextWindowTokens > 0 &&
    input.contextTokens / input.contextWindowTokens >=
      PROMOTION_TRIPWIRES.contextWindowRatio
  ) {
    return { fire: true, reason: "tripwire_context_share" };
  }
  if (input.finishAttemptedWithFailedVerify) {
    return { fire: true, reason: "tripwire_finish_failed_verify" };
  }
  return { fire: false };
}

function errorCountNotFalling(counts: readonly number[]): boolean {
  if (counts.length < PROMOTION_TRIPWIRES.verifyRunsWithoutDrop) return false;
  const recent = counts.slice(-PROMOTION_TRIPWIRES.verifyRunsWithoutDrop);
  return recent[recent.length - 1]! >= recent[0]!;
}
