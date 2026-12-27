export {
  buildReadonlyDiscoveryGrant,
  allowsDiscoveryDryRunChecks,
  DISCOVERY_TOOLS,
  DISCOVERY_CORE_TOOLS,
  DISCOVERY_NAVIGATION_TOOLS,
  DISCOVERY_PRECISION_TOOLS,
  DISCOVERY_DRY_RUN_TOOL,
  DIG_DRY_RUN_COMMAND_PREFIXES,
} from "./BuildReadonlyDiscoveryGrant";
export { shouldRunDiscoveryPass } from "./ShouldRunDiscoveryPass";
export type { ShouldRunDiscoveryPassInput } from "./ShouldRunDiscoveryPass";
export {
  enforceDiscoveryQualityFloor,
  countProductiveReads,
  isProductiveDiscoveryPath,
} from "./EnforceDiscoveryQualityFloor";
export type {
  EnforceDiscoveryQualityFloorInput,
  EnforceDiscoveryQualityFloorResult,
} from "./EnforceDiscoveryQualityFloor";
export {
  runDiscoveryPass,
  clipDiscoveryObjective,
  countBudgetFileReads,
  discoveryUsesWorkspaceReads,
  DISCOVERY_OBJECTIVE_MAX_CHARS,
  extractObjectivePeekPaths,
} from "./RunDiscoveryPass";
export type {
  RunDiscoveryPassInput,
  RunDiscoveryPassResult,
} from "./RunDiscoveryPass";
export { resolvePlanDiscoveryTaskSize } from "./ResolvePlanDiscoveryTaskSize";
export type { PlanDiscoveryTaskSize } from "./ResolvePlanDiscoveryTaskSize";
export { runDiscoveryModelLoop } from "./RunDiscoveryModelLoop";
export type {
  RunDiscoveryModelLoopInput,
  RunDiscoveryModelLoopResult,
} from "./RunDiscoveryModelLoop";
export {
  resolveDiscoveryDigFloor,
  isDiscoveryDigFloorMet,
  decideDiscoveryDigAction,
  renderDiscoveryDigNudge,
  resolveKeepDiggingSafetyLimits,
  resolveDiscoveryStop,
  advanceStableReady,
  DISCOVERY_STABLE_READY_TURNS,
} from "./DiscoveryDigPolicy";
export type {
  DigTaskSize,
  DiscoveryDigFloor,
  DiscoveryDigEvidence,
  DiscoveryDigDecision,
  DiscoveryLlmProgress,
  StableReadyTracker,
} from "./DiscoveryDigPolicy";
export {
  assessDiscoveryProgress,
  formatDiscoveryProgressPreview,
  refineAssessmentAgainstEvidence,
} from "./AssessDiscoveryProgress";
export type { DiscoveryProgressAssessment } from "./AssessDiscoveryProgress";
export {
  resolveDiscoveryReadiness,
  DISCOVERY_READY_STATUSES,
} from "./DiscoveryReadiness";
export type {
  DiscoveryReadiness,
  DiscoveryReadyStatus,
} from "./DiscoveryReadiness";
export { discoveryToolDefinitions } from "./DiscoveryToolSchemas";
export { filterPackFocusForObjective } from "./FilterPackFocusForObjective";
export type { FilterPackFocusForObjectiveResult } from "./FilterPackFocusForObjective";
export {
  pickRootPeekPaths,
  peekDiscoveryFromWorkspaceRoot,
  discoveryQueryGlobHints,
} from "./DiscoveryRootPeeks";
export type { DiscoveryRootPeekResult } from "./DiscoveryRootPeeks";

export {
  requiresPlanDiscoveryQualityFloor,
  isProductiveDiscoveryReadPath,
  countProductiveDiscoveryReads,
  countDigLoopReads,
  isDigLoopReadReason,
  DISCOVERY_DIG_LOOP_READ_REASON,
  DISCOVERY_FOCUS_PEEK_REASON,
  DISCOVERY_ROOT_PEEK_REASON,
  isPlanDiscoveryEvidenceSufficient,
  isThoroughPlanDiscoveryEvidenceSufficient,
  clarifyAfterInsufficientPlanDiscovery,
  shouldPreferDiscoverySymbolEvidence,
  shouldRequireDiscoverySymbolEvidence,
  usesThoroughPlanDiscoveryEvidence,
  shouldClarifyAfterPlanDiscovery,
  resolvePlanDiscoveryMinSearches,
} from "./PlanDiscoveryQuality";
export type {
  PlanningDepthForQuality,
  PlanningTaskSizeForQuality,
  PlanDiscoverySufficiencyOptions,
} from "./PlanDiscoveryQuality";

export { ensurePlanClarifyDraft } from "./EnsurePlanClarifyDraft";
export { formatPlanAnswerWithNextPhase } from "./FormatPlanAnswerWithNextPhase";
export {
  applyPlanScopePhaseBounds,
  boundImpactSeedsForPlanScope,
} from "./ApplyPlanScopePhaseBounds";
export type {
  PlanScopeChoiceParams,
  PlanScopePhaseBounds,
} from "./ApplyPlanScopePhaseBounds";

export {
  applyPlanModeDiscoveryContract,
  isAgentWidePlanningScope,
} from "./PlanDiscoveryContract";
export type {
  PlanningDepthForContract,
  PlanningTaskSizeForContract,
} from "./PlanDiscoveryContract";
export { isPlanningFollowUp } from "./IsPlanningFollowUp";
export {
  normalizePlanningPath,
  isSafeRelativePlanningPath,
  uniqueStrings,
} from "./PlanningPathUtils";
export {
  isProsePathToken,
  resolveDiscoverySeedPaths,
  DISCOVERY_SEED_DROP_REASONS,
} from "./DiscoverySeedPaths";
export type {
  DiscoverySeedDropReason,
  DroppedSeedPath,
  RewrittenSeedPath,
  DiscoverySeedPathResolution,
} from "./DiscoverySeedPaths";
export {
  inferDiscoveryTargetKind,
  buildScopedRepoMapForPlanning,
  toPlanningBuildEvidence,
  inferLanguageFromPaths,
  buildPlanningQuery,
  looksLikeMultiItemPlanGuidance,
} from "./PlanningQuery";
export type { PlanningTaskSize } from "./PlanningPathHints";
export {
  resolveFollowUpPlanningTaskSize,
  extractPriorPathHints,
  resolvePriorPathHintBudget,
  mergeContextPathsWithPriorHints,
  collectPreferredPlanningPaths,
  collectTrustedSeedPaths,
  extractFileLikePaths,
} from "./PlanningPathHints";
