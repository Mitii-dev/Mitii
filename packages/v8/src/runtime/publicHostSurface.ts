/** Stable host symbols owned by runtime after the engine tree cleanup. */

export {
  V8_ENGINE_SCHEMA_VERSION,
  V8_ENGINE_IMPLEMENTATIONS,
  V8_ENGINE_REASON_CODES,
} from "./adapters/compose/V8EngineConstants";
export type {
  V8EngineImplementation,
  V8EngineReasonCode,
} from "./adapters/compose/V8EngineConstants";

export {
  V8_ENGINE_PROMOTION,
  defaultV8EngineImplementation,
  isKnownV8EngineImplementation,
} from "./adapters/compose/V8EnginePromotion";
export type { V8EnginePromotion } from "./adapters/compose/V8EnginePromotion";

export {
  V8_ENGINE_THRESHOLDS,
  V8_ENGINE_DROPPED_LEGACY_KEYS,
  resolveV8EngineThresholds,
  v8EngineThresholdsSchema,
  v8EngineThresholdsOverridesSchema,
} from "./helpers/thresholds/V8EngineThresholds";
export type {
  V8EngineThresholds,
  V8EngineThresholdsOverrides,
} from "./helpers/thresholds/V8EngineThresholds";

export {
  V8_ENGINE_BANDS,
  V8_ENGINE_BAND_CEILINGS,
  V8_ENGINE_BAND_TABLE,
  resolveV8EngineBand,
  v8EngineBandDefinition,
  listV8EngineBands,
  resolveV8LoopPolicyThresholds,
} from "./helpers/thresholds/V8EngineBands";
export type {
  V8EngineBand,
  V8EngineBandDefinition,
  ResolveV8LoopPolicyInput,
  ResolvedV8LoopPolicy,
} from "./helpers/thresholds/V8EngineBands";

export {
  agentEngineStartInputSchema,
  agentEngineResumeInputSchema,
  agentEngineRestoreInputSchema,
  agentEngineRestoreResultSchema,
  restorePointSchema,
  restorePointSummarySchema,
  agentRunBudgetSchema,
  agentRunResultSchema,
  agentRunStatusSchema,
  agentRunSuspensionSchema,
  agentRunUsageSchema,
  agentReasonCodeSchema,
  agentSuspensionKindSchema,
  agentActiveStageSchema,
  agentEventTypeSchema,
  agentEngineErrorCodeSchema,
  runEventSchema,
  runEvidenceSchema,
  AgentEngineError,
} from "./contracts/host";
export type {
  AgentEngineStartInput,
  AgentEngineResumeInput,
  AgentEngineRestoreInput,
  AgentEngineRestoreResult,
  AgentEngineDependencies,
  AgentRunBudget,
  AgentRunHandle,
  AgentRunResult,
  AgentRunStatus,
  AgentRunSuspension,
  AgentRunUsage,
  AgentSuspensionKind,
  AgentActiveStage,
  AgentEngineErrorCode,
  AgentEngineClockPort,
  AgentEngineIdGeneratorPort,
  AgentEngineIntakePort,
  AgentEngineUnderstandingPort,
  AgentEngineDecisionPort,
  AgentEnginePromptPort,
  AgentEngineSkillsPort,
  AgentEngineMemoryPort,
  AgentEnginePlanningPort,
  AgentEngineRepositoryStatePort,
  AgentEngineRepositoryContextPort,
  AgentEngineToolRuntimePort,
  AgentEngineVerificationPort,
  AgentEngineReviewPort,
  RunEvent,
  RunEvidence,
  RunEvidenceIssue,
  RestorePoint,
  RestorePointSummary,
} from "./contracts/host";

export {
  AGENT_ENGINE_SCHEMA_VERSION,
  AGENT_LOG_VERBOSITIES,
  DEFAULT_AGENT_LOG_VERBOSITY,
} from "./contracts/host/constants";
export type { AgentLogVerbosity } from "./contracts/host/constants";

export {
  AGENT_ENGINE_THRESHOLDS,
  DEFAULT_TOOL_DEFINITIONS,
} from "./helpers/thresholds/AgentEnginePolicy";
export {
  resolveAgentEngineThresholds,
  agentEngineThresholdsSchema,
  agentEngineThresholdsOverridesSchema,
} from "./helpers/thresholds";
export type {
  AgentEngineThresholds,
  AgentEngineThresholdsOverrides,
  ResolveLoopPolicyThresholdsInput,
  ResolvedLoopPolicy,
} from "./helpers/thresholds";
export {
  resolveLoopPolicyThresholds,
  resolveLoopPolicyBandThresholds,
} from "./helpers/thresholds";
export {
  LOOP_POLICY_WINDOW_BANDS,
  LOOP_POLICY_WINDOW_BAND_CEILINGS,
  LOOP_POLICY_WINDOW_BAND_TABLE,
  resolveLoopPolicyWindowBand,
  loopPolicyWindowBandDefinition,
  listLoopPolicyWindowBands,
  POLICY_LAB_SCHEMA_VERSION,
  policyLabFileSchema,
  EMPTY_POLICY_LAB,
  parsePolicyLabFile,
  tryParsePolicyLabFile,
  resolvePolicyLabOverrides,
  mergeLabUnderHostOverrides,
  promotePolicyLabToShip,
  labLoopDeltas,
  labWindowDeltas,
} from "./helpers/thresholds/policyLabIndex";
export type {
  LoopPolicyWindowBand,
  LoopPolicyWindowBandDefinition,
  PolicyLabFile,
  ResolvePolicyLabOverridesInput,
  ResolvedPolicyLabOverrides,
  PromotePolicyLabInput,
  PromotePolicyLabResult,
} from "./helpers/thresholds/policyLabIndex";

export {
  shouldForcePreflightRepairLock,
  preflightErrorsMatchUserRequest,
  preflightDiagnosticsForUserRequest,
} from "./helpers/user-path-priority";
export {
  ToolLoopGuard,
  buildToolLoopCallSignature,
  buildToolLoopResultSignature,
  softToolLoopNudgeMessage,
  forceFinalToolLoopMessage,
} from "./helpers/loop-rails/tool-loop-guard/ToolLoopGuard";
export type {
  ToolLoopCall,
  ToolLoopResult,
  ToolLoopCallDecision,
  ToolLoopResultDecision,
  ToolLoopGuardOptions,
} from "./helpers/loop-rails/tool-loop-guard/ToolLoopGuard";
export {
  decideTruncationRecovery,
  truncationWarningMessage,
} from "./helpers/loop-rails/truncation/DecideTruncationRecovery";
export type {
  TruncationRecoveryKind,
  TruncationRecoveryDecision,
} from "./helpers/loop-rails/truncation/DecideTruncationRecovery";
export {
  isCompleteToolCall,
  discardIncompleteToolCalls,
} from "./helpers/complete-tool-calls";
export { runV8MutationCritic } from "./helpers/loop-rails/mutation-critic";
export type { V8MutationCriticDecision } from "./helpers/loop-rails/mutation-critic";
export {
  filterToolDefinitions,
  toToolIndexDefinition,
  TOOL_INDEX_INPUT_SCHEMA,
  DESCRIBE_TOOL_NAME,
  FULL_SCHEMA_TOOL_IDS,
} from "./helpers/progressive-tools";
export {
  resolveShapedDiscoveryProfile,
  SHAPED_DISCOVERY_PROFILES,
} from "./helpers/shaped-discovery";
export type { ShapedDiscoveryProfile } from "./helpers/shaped-discovery";

export { EventBus } from "./helpers/events/EventBus";
export { RunBudgetTracker } from "./helpers/budgets/RunBudget";
export {
  ToolCallCache,
  rebaseToolResult,
} from "./helpers/store/EngineToolCallCache";
export {
  ReadLedger,
  buildAlreadyReadToolResult,
} from "./helpers/mutation-cache/ReadLedger";
export type { ReadLedgerEntry } from "./helpers/mutation-cache/ReadLedger";
export type {
  AgentRunCheckpoint,
  AgentEngineRunCheckpointStorePort,
  PendingApprovalState,
  PendingGrantExpansionState,
} from "./adapters/checkpoint/RunCheckpoint";

export {
  CONTEXT_EPOCH_SOURCE_KEYS,
  MID_CONVERSATION_SYSTEM_MARKERS,
  InMemoryContextEpochStore,
  admitContextEpoch,
  appendMidConversationSystemMessage,
  baselinePrefixMatches,
  buildContextEpochSnapshot,
  extractBaselineSystemText,
  hashContextText,
  initializeContextEpoch,
  isMidConversationSystemContent,
  markContextEpochForReplacement,
  normalizeContextEpochSnapshot,
  observedIdsFromContextEpoch,
  pinBaselineSystemMessage,
  reconcileContextEpoch,
  replaceContextEpoch,
  stripMidConversationSystemMessages,
  wrapMidConversationSystemText,
} from "./helpers/context-epoch";
export type {
  AdmitContextEpochInput,
  ContextEpoch,
  ContextEpochAdmitResult,
  ContextEpochReconcileResult,
  ContextEpochSnapshot,
  ContextEpochStorePort,
} from "./helpers/context-epoch";

export {
  SYSTEM_CONTEXT_SOURCE_KEYS,
  SYSTEM_CONTEXT_UNAVAILABLE,
  assertSystemContextKey,
  combineSystemContexts,
  composeMitiiSystemContext,
  emptySystemContext,
  encodeJson,
  initializeSystemContext,
  makeSystemContextSource,
  reconcileSystemContext,
  replaceSystemContext,
} from "./helpers/system-context";
export type {
  ObservedContextSourceValues,
  SystemContext,
  SystemContextGeneration,
  SystemContextReconcileResult,
  SystemContextSnapshot,
  SystemContextSourceDefinition,
} from "./helpers/system-context";

export {
  SESSION_HISTORY_POLICY,
  SESSION_HISTORY_PROJECTION_MARKERS,
  InMemorySessionHistoryArchive,
  looksReferentialSessionQuery,
  resolveSessionHistoryProjectionBudgetChars,
  retrieveSessionHistory,
  isSessionHistoryCheckpointContent,
} from "./helpers/session-history";
export type {
  SessionHistoryArchivePort,
  SessionHistoryRecord,
  SessionHistoryRetrieveHit,
  SessionHistoryRetrieveResult,
} from "./helpers/session-history";

export { composeV8Engine } from "./adapters/compose/ComposeV8Engine";
export type { ComposeV8EngineOptions } from "./adapters/compose/ComposeV8EngineOptions";
export {
  composeAgentEngine,
  composeReadOnlyAgentEngine,
  parseV8EngineImplementation,
  isMitiiAgentEngine,
} from "./adapters/compose/ComposeAgentEngine";
export type {
  ComposeAgentEngineOptions,
  ComposeReadOnlyAgentEngineOptions,
  ComposedAgentEngine,
  MitiiAgentEngine,
} from "./adapters/compose/ComposeAgentEngine";
export { compareEngineImplementations } from "./adapters/compose/CompareEngineImplementations";
export type {
  CompareEngineImplementationsResult,
  EngineComparePair,
} from "./adapters/compose/CompareEngineImplementations";
export { InMemoryRunCheckpointStore } from "./adapters/checkpoint/InMemoryRunCheckpointStore";
export { FileRunCheckpointStore } from "./adapters/checkpoint/FileRunCheckpointStore";
