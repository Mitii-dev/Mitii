export {
  TOOL_RUNTIME_SCHEMA_VERSION,
  CODE_INTELLIGENCE_TOOL_IDS,
  DIAGNOSTICS_TOOL_IDS,
  CHANGE_IMPACT_TOOL_IDS,
  READ_ONLY_TOOL_IDS,
  NETWORK_TOOL_IDS,
  MUTATION_TOOL_IDS,
  GITHUB_MUTATION_TOOL_IDS,
  GIT_MUTATION_TOOL_IDS,
  PROCESS_TOOL_IDS,
  OPT_IN_MUTATION_TOOL_IDS,
  TOOL_BACKENDS,
  TOOL_RESULT_STATUSES,
  TOOL_REASON_CODES,
  PATCH_CURRENT_CONTENT_REASON_CODES,
  PATCH_TARGETED_DISCOVERY_REASON_CODES,
  TOOL_RUNTIME_ERROR_CODES,
  TOOL_EFFECTS,
  isPatchCurrentContentReason,
  isPatchTargetedDiscoveryReason,
} from "./constants";

export {
  DEFAULT_TOOL_TIMEOUT_MS,
  DEFAULT_COMMAND_TIMEOUT_MS,
  DEFAULT_READONLY_COMMAND_TIMEOUT_MS,
  DEFAULT_PROMPT_IDLE_MS,
  DEFAULT_MAX_OUTPUT_BYTES,
  DEFAULT_MAX_FILE_BYTES,
  DEFAULT_MAX_LIST_ENTRIES,
  DEFAULT_MAX_SEARCH_MATCHES,
  DEFAULT_ALLOWED_COMMAND_ENV,
  DEFAULT_READONLY_COMMAND_PREFIXES,
  DEFAULT_MAX_GLOB_RESULTS,
  DEFAULT_MAX_READ_MANY_FILES,
  DEFAULT_MAX_BYTES_PER_FILE_MANY,
  MAX_APPLY_PATCH_PATCHES,
  DEFAULT_FALLBACK_MUTATION_BUDGET,
  DEFAULT_DIAGNOSTICS_SETTLE_TIMEOUT_MS,
  DEFAULT_DIAGNOSTICS_SETTLE_POLL_MS,
  DEFAULT_DIAGNOSTICS_SETTLE_STABLE_READS,
} from "./defaults";

export {
  ToolRuntimePipeline,
  fingerprintToolCall,
} from "./pipeline/ToolRuntimePipeline";
export type {
  ToolExecuteOptions,
  ToolRuntimePipelineOptions,
  RollbackMutationInput,
} from "./pipeline/ToolRuntimePipeline";
export type { ToolApprovalToken } from "./pipeline/types";
export type {
  AppliedMutation,
  AppliedMutationFile,
  AppliedMutationObserver,
} from "./pipeline/ToolRuntimePipeline";

export {
  StructuralShadowGrantAuthorizer,
  compileToolGrantToCedar,
} from "./shadow";
export type {
  ShadowAuthorizeDecision,
  ShadowAuthorizeResult,
  ShadowGrantAuthorizer,
} from "./shadow";

export {
  ADVERSARY_HIGH_RISK_TOOL_IDS,
  isAdversaryHighRiskTool,
} from "./adversary";
export type {
  AdversaryDecision,
  AdversaryEvaluateInput,
  AdversaryEvaluateResult,
  AdversaryFailMode,
  ToolAdversaryPort,
} from "./adversary";

export {
  ToolRegistry,
  createBuiltinToolRegistry,
  defineTool,
  BUILTIN_TOOLS,
  listBuiltinModelToolDefinitions,
  listBuiltinReadOnlyModelToolDefinitions,
  listBuiltinMutationModelToolDefinitions,
  listModelToolDefinitions,
  toModelToolDefinition,
} from "./registry";
export {
  DEFAULT_TOOL_DEFINITIONS,
  DEFAULT_READ_ONLY_TOOL_DEFINITIONS,
  DEFAULT_MUTATION_TOOL_DEFINITIONS,
} from "./catalog/DefaultToolDefinitions";
export type {
  RegisteredTool,
  ToolExecutionContext,
  ToolExecutionResult,
  ToolHandler,
  ToolDefinition,
  RuntimeModelToolDefinition,
} from "./registry";

export {
  toolInvocationInputSchema,
  toolResultSchema,
  toolResultStatusSchema,
  toolAuditEventSchema,
  toolCapabilityDescriptorSchema,
  toolCapabilityStatusSchema,
  toolBackendSchema,
  toolEffectSchema,
  toolRuntimeErrorCodeSchema,
  toolReasonCodeSchema,
  ToolRuntimeError,
} from "./contracts";
export type {
  ToolInvocationInput,
  ToolResult,
  ToolResultStatus,
  ToolAuditEvent,
  ToolCapabilityDescriptor,
  ToolBackend,
  ToolEffect,
  ToolRuntimeErrorCode,
  ToolReasonCode,
  ToolRuntimePorts,
  WorkspaceFileSystemPort,
  ProcessPort,
  ProcessExecRequest,
  ProcessOutputChunk,
  ProcessExecResult,
  DiagnosticsPort,
  DiagnosticItem,
  DiagnosticsSettleOptions,
  GitPort,
  NetworkPort,
  NetworkFetchRequest,
  NetworkFetchResult,
  SearchPort,
  WorkspaceTextSearchPort,
  WorkspaceTextSearchMatch,
  WorkspaceTextSearchRequest,
  WorkspaceTextSearchResult,
  AstGrepPort,
  AstGrepMatch,
  AstGrepSearchRequest,
  AstGrepSearchResult,
  RepositoryGraphPort,
  CodeNavigationPort,
  ToolOutputSpillPort,
  ToolOutputSpillStoreRequest,
  ToolOutputSpillStoreResult,
} from "./contracts";

export {
  InMemoryFileSystemAdapter,
  directory,
  file,
  symlink,
  NodeWorkspaceFileSystemAdapter,
  NodeProcessAdapter,
  InMemoryProcessAdapter,
  InMemoryDiagnosticsAdapter,
  InMemoryGitAdapter,
  NodeGitAdapter,
  Libgit2GitAdapter,
  statusFromPorcelainRaw,
  NodeNetworkAdapter,
  InMemoryNetworkAdapter,
  InMemoryToolOutputSpillAdapter,
  FileSystemWorkspaceTextSearchAdapter,
} from "./adapters";
export type { ProcessHandler } from "./adapters";

export {
  GitArgSafetyError,
  assertSafeGitArg,
  assertSafeGitPathArgs,
  appendPathsAfterDoubleDash,
  GIT_PORCELAIN_MAX_FILES,
  parseAheadBehind,
  parseGitPorcelain,
  parsePorcelainWorkingTree,
  flattenPorcelainFiles,
  gitStatusPathsFromPorcelain,
  porcelainToReviewEntries,
} from "./internal/git";
export type {
  GitPorcelainChangeGroup,
  GitPorcelainFile,
  GitPorcelainParseResult,
  GitPorcelainReviewStatus,
  GitPorcelainReviewEntry,
} from "./internal/git";

export {
  boundToolOutput,
  headTailPreview,
  isMitiiBoundedToolOutput,
  BOUNDED_OUTPUT_MARKER,
} from "./output";
export type {
  BoundToolOutputParams,
  BoundToolOutputResult,
  MitiiBoundedToolOutput,
} from "./output";

export type {
  MutationCheckpoint,
  CheckpointFileSnapshot,
} from "./pipeline/ToolRuntimePipeline";

export {
  validateMutationBatch,
  MutationBatchValidationError,
} from "./mutationBatch";

export { innermostCommandArgv } from "./shellWrapper";
export {
  coerceArgumentsToSchema,
  TOOL_ARGS_JSON_STRING_COERCED,
} from "./coerceArguments";
export {
  canonicalizeHostProjectStoreRelativePath,
  resolveHostProjectStoreRootSync,
} from "./hostProjectStore";
