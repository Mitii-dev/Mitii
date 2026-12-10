/**
 * Whether the Continue-override streak should reset after a tool batch.
 *
 * `maxContinueOverrides` caps consecutive stall Continues without progress —
 * not a whole-run lifetime budget. Successful mutation / git write after a
 * Continue proves forward motion and restores the override allowance.
 */
export function shouldResetContinueOverrideCount(params: {
  continueOverrideCount?: number;
  batchHadSuccessfulMutation?: boolean;
  batchHadSuccessfulGitWrite?: boolean;
}): boolean {
  if ((params.continueOverrideCount ?? 0) <= 0) return false;
  return Boolean(
    params.batchHadSuccessfulMutation || params.batchHadSuccessfulGitWrite,
  );
}
