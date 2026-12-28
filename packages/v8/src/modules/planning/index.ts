export {
  PLANNING_SCHEMA_VERSION,
  PLANNING_STATUSES,
  PLAN_STEP_RISK_LEVELS,
  PLAN_CHANGE_IMPACTS,
  PLAN_CONTEXT_KINDS,
  PLAN_STRATEGIES,
  PLANNING_REASON_CODES,
  PLANNING_ERROR_CODES,
  PLANNING_REASON,
  PLANNING_STAGES,
  PLANNING_MESSAGES,
} from "./constants";

export {
  DEFAULT_PLANNING_BUDGET_TOKENS,
  DEFAULT_PLAN_CHARACTERS_PER_TOKEN,
  DEFAULT_MAX_PLAN_PHASES,
  DEFAULT_MAX_STEPS_PER_PHASE,
  DEFAULT_MAX_OPEN_QUESTIONS,
} from "./defaults";

export {
  PLAN_STEP_PATH_LIMITS,
  PLANNING_WORKING_SET_POLICY,
  PACKAGE_MANAGER_MUTATIONS,
  type PackageManagerMutation,
} from "./rules";

export { PlanningPipeline } from "./flow/PlanningPipeline";
export {
  compileDiscoveryBrief,
  collectDiscoveryImpactSeedPaths,
  formatClarifyAsAnswer,
  formatPlanAsAnswer,
  formatPlanSummaryAnswer,
  inferPlanStrategyFromArtifact,
  serializePlanForPrompt,
  serializePlanText,
  shortPlanTitle,
  buildPlanPhaseMermaid,
  sanitizeMermaidPhaseLabel,
} from "./flow/PlanningPipeline";
export type { PlanPhaseMermaidInput } from "./flow/PlanningPipeline";
export {
  draftClarifyFromDiscovery,
  buildFallbackClarifyDraft,
  detailPlanPhase,
  phaseNeedsDetail,
} from "./adapters/llm";
export {
  remapPathThroughScaffoldMapping,
  remapScaffoldChangeSurfaces,
  resolveScaffoldPackageMapping,
} from "./helpers/remapScaffoldChangeSurfaces";
export type { PlanStrategyResolution } from "./flow/PlanningPipeline";

export {
  resolvePlanStrategy,
  resolvePlanStrategyRules,
  isRepairIntent,
  isArchitecturePlanningAsk,
  isMediumOrLargerTask,
} from "./helpers/ResolvePlanStrategy";

export {
  changeLikePhaseName,
  isConcretePlanTargetRef,
  isConcretePlanVerification,
} from "./helpers/concretePlanTargets";
export {
  isConcretePlanStep,
  namesPackageManagerMutation,
  type ConcretePlanStepShape,
} from "./helpers/concretePlanStep";

export { thinDiscoveryBriefForClarify } from "./helpers/thinDiscoveryBriefForClarify";
export { retainDiscoveryExcerpt } from "./helpers/retainDiscoveryExcerpt";
export { collectObservedFacts } from "./helpers/collectObservedFacts";
export { inspectPackageScripts } from "./helpers/inspectPackageScripts";
export { listObservedTests } from "./helpers/listObservedTests";
export { extractImportPaths } from "./helpers/extractImportPaths";
export { buildPlanMemoryFacts } from "./helpers/BuildPlanMemoryFacts";
export type { PlanMemoryFact } from "./helpers/BuildPlanMemoryFacts";
export { impactReportsFromImports } from "./helpers/impactReportsFromImports";
export {
  dropPlanExpectOutputFor,
  expectOutputWrittenByPlan,
} from "./helpers/dropUnobservedExpectOutput";
export {
  hasResolvedPlanScopeChoice,
  resolvePlanScopeId,
  collectCompletedPlanScopeIds,
  PLAN_SCOPE_DEFS,
  PLAN_SCOPE_ORDER,
} from "./helpers/planScopeChoice";
export type { PlanScopeId, PlanScopeChoiceParams } from "./helpers/planScopeChoice";
export {
  askNeedsPlanScopeFork,
} from "./helpers/askNeedsPlanScopeFork";
export type { PlanScopeForkEvidence } from "./helpers/askNeedsPlanScopeFork";
export {
  boundPreferredPathsForPlanScope,
  scorePathForPlanScope,
  planScopeDiscoveryHint,
  planScopeProcessHint,
  planScopeSearchQueries,
} from "./helpers/planScopeBounds";
export {
  remainingPlanScopeIds,
  formatNextPlanPhaseOffer,
  appendNextPlanPhaseOffer,
} from "./helpers/planScopeCampaign";

export {
  planningInputSchema,
  planningTaskEvidenceSchema,
  planningTaskSizeSchema,
  planningSkillHintSchema,
  explorationDepthSchema,
  planningScopedRepoMapSchema,
  planningBuildEvidenceSchema,
  planningImpactReportSchema,
  planningPriorRejectionSchema,
  planningWorkspaceProjectSchema,
  planningObservedCommandOutputSchema,
  PLANNING_OBSERVED_COMMAND_OUTPUTS_MAX,
  DISCOVERY_OBSERVATION_LIMITS,
  discoveryBriefSchema,
  discoveryObservationSchema,
  planArtifactSchema,
  planPhaseSchema,
  planStepSchema,
  planRiskSchema,
  planAlternativeSchema,
  planVerificationSchema,
  planDimensionsSchema,
  planContextRefSchema,
  planCapabilitiesSchema,
  planStrategySchema,
  planStrategyDecisionSchema,
  discoveredPlanStepSchema,
  discoveredPlanDraftSchema,
  planClarifyOptionSchema,
  planClarifyDraftSchema,
  planningResultSchema,
  PlanningError,
  planningErrorCodeSchema,
} from "./contracts";
export type {
  PlanningInput,
  PlanningParsedInput,
  PlanningTaskEvidence,
  PlanningSkillHint,
  ExplorationDepth,
  PlanningScopedRepoMap,
  PlanningBuildEvidence,
  PlanningImpactReport,
  PlanningPriorRejection,
  PlanningWorkspaceProject,
  PlanningObservedCommandOutput,
  DiscoveryBrief,
  DiscoveryObservation,
  DiscoveryFileRef,
  DiscoveryListing,
  DiscoveryTarget,
  DiscoveryChangeSurface,
  DiscoveryVerificationHint,
  PlanArtifact,
  PlanChangeImpact,
  PlanPhase,
  PlanStep,
  PlanRisk,
  PlanAlternative,
  PlanVerification,
  PlanDimensions,
  PlanContextRef,
  PlanContextKind,
  PlanCapabilities,
  PlanStrategy,
  PlanStrategyDecision,
  DiscoveredPlanStep,
  DiscoveredPlanDraft,
  PlanClarifyOption,
  PlanClarifyDraft,
  PlanningResult,
  PlanningStatus,
  PlanningReasonCode,
  PlanStepRiskLevel,
  PlanningErrorCode,
} from "./contracts";

export type { PlanningLlmPort } from "./ports/PlanningLlmPort";
export type {
  PlanningWriteTargetPort,
  PlanningWriteTargetPartition,
} from "./ports/PlanningWriteTargetPort";
export type { ModuleLoggerPort } from "./ports/ModuleLoggerPort";
export { noopModuleLogger } from "./ports/ModuleLoggerPort";

/** Bridge maps — understanding → planning evidence / impact. */
export {
  mapUnderstandingToPlanningEvidence,
  collectPlanningImpactReports,
} from "./helpers";
