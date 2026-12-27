/**
 * Known RunState (storeroom) slice keys (§11.10).
 * StoreManager stays stringly; this catalog documents the live inventory.
 */

export const RUN_STATE_KEYS = [
  "situationPack",
  "assessment",
  "decision",
  "contextBundle",
  "selectedMemoryFacts",
  "planArtifact",
  "savedPlanPath",
  "planFingerprint",
  "planContentFingerprint",
  "livingPlanReviseEnabled",
  "livingPlanReviseCount",
  "livingPlanHardDrift",
  "activePlanBrief",
  "activeTaskEvidence",
  "planPipeline",
  "planExit",
  "planSteer",
  "taskList",
  "taskHandoffs",
  "verifyBaseline",
  "verifyFinish",
  "lastVerify",
  "toolJournal",
  "toolSummaries",
  "lastAssistantText",
  "mcpServerIds",
  "executionSeed",
  "windowPolicy",
  "windowBand",
  "taskSize",
  "promotionRequest",
  "promotionCount",
  "planHollowRetry",
  "planHollowRejection",
  "verifyApprovalBudget",
  "objectiveChecks",
  "objectiveRepairCount",
  "hostSituationCarry",
  "originalAsk",
] as const;

export type RunStateKey = (typeof RUN_STATE_KEYS)[number];

export function isRunStateKey(key: string): key is RunStateKey {
  return (RUN_STATE_KEYS as readonly string[]).includes(key);
}
