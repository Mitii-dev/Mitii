/**
 * Task List public surface.
 *
 * Prefer `TaskListPipeline` for apply / derive / refill / discovery.
 */

export {
  TASK_LIST_SCHEMA_VERSION,
  TASK_ITEM_STATUSES,
  TASK_BLOCKED_BY,
  TASK_LIST_SOURCES,
  TASK_LIST_PURPOSES,
  TASK_LIST_APPLY_STATUSES,
  TASK_LIST_REASON_CODES,
  TASK_LIST_REASON,
  TASK_LIST_ERROR_CODES,
  TASK_LIST_MESSAGES,
  TASK_LIST_STAGES,
  UPDATE_TODOS_TOOL_NAME,
  UPDATE_TODOS_TOOL_ALIASES,
} from "./constants";
export type {
  TaskListReasonCodeConst,
  TaskListStageName,
} from "./constants";

export {
  DEFAULT_MAX_TASKS,
  MAX_TASKS_CAP,
  DEFAULT_MIN_TASKS,
  DEFAULT_MAX_TASK_TITLE_CHARS,
  DEFAULT_MAX_TASK_DETAIL_CHARS,
  DEFAULT_MAX_TASK_ID_CHARS,
  DEFAULT_MAX_TASK_PATHS,
  DEFAULT_MAX_TASK_WRITE_PATHS,
  DEFAULT_MAX_TASK_PATH_CHARS,
  DEFAULT_MAX_TASK_ACTION_CHARS,
  DEFAULT_MAX_TASK_DONE_WHEN_CHARS,
  DEFAULT_MAX_TASK_VERIFY_CHARS,
} from "./defaults";

export { TASK_LIST_POLICY, resolveMaxTasks } from "./rules";

export { TaskListPipeline } from "./flow/TaskListPipeline";
export type { TaskListPipelineDependencies } from "./flow/TaskListPipeline";

export {
  taskListApplyInputSchema,
  taskListDraftItemSchema,
  taskListPatchItemSchema,
  taskListOperationSchema,
  taskItemSchema,
  taskItemStatusSchema,
  taskListSchema,
  taskListSourceSchema,
  taskListPurposeSchema,
  taskListApplyResultSchema,
  taskListApplyStatusSchema,
  taskListReasonCodeSchema,
  TaskListError,
  taskListErrorCodeSchema,
  noopModuleLogger,
} from "./contracts";
export type {
  TaskListApplyInput,
  TaskListDraftItem,
  TaskListPatchItem,
  TaskListOperation,
  TaskItem,
  TaskItemStatus,
  TaskList,
  TaskListSource,
  TaskListPurpose,
  TaskListApplyResult,
  TaskListApplyStatus,
  TaskListReasonCode,
  TaskListErrorCode,
  ModuleLoggerPort,
} from "./contracts";

export {
  parseTaskListMarkdown,
  serializeTaskListForPrompt,
  serializeTaskListGuidance,
  serializeTaskListMarkdown,
  serializeWorkingSetForLoop,
  serializeWorkingSetChecklistLines,
  WORKING_SET_MARKER,
  taskListProgress,
  collectCompletedTaskPaths,
  extractDiagnosticCodeHint,
  itemMentionsAnyPath,
  itemWriteTargetsMatchChangedFiles,
  normalizeTaskPath,
  taskItemPaths,
  taskPathsMatch,
} from "./helpers/SerializeTaskBrief";
export type { TaskListSerializeOptions } from "./helpers/SerializeTaskBrief";
export { buildTaskBrief } from "./flow/steps/7-build-task-brief";
export { seedAgentTasks } from "./helpers/SeedAgentTasks";
export { seedAgentBrief } from "./flow/steps/8-seed-agent-brief";
export { bindTaskEvidence } from "./helpers/BindTaskEvidence";
export type {
  BindTaskEvidenceInput,
  BindTaskEvidenceResult,
} from "./helpers/BindTaskEvidence";
export {
  mergeMutationEvidence,
  mutationEvidencePaths,
  mutationsFromChangedPaths,
  writeTargetSatisfiedByMutations,
} from "./helpers/MutationEvidence";
export type { MutationEvidence } from "./helpers/MutationEvidence";
export { taskBriefSchema } from "./contracts";
export type { TaskBrief } from "./contracts";
export {
  PHASE_OUTCOME_REASON_CODES,
  phaseOutcomeClaimSchema,
  phaseOutcomeVerdictSchema,
  phaseUnchangedDeclarationSchema,
} from "./contracts";
export type {
  PhaseOutcomeClaim,
  PhaseOutcomeReasonCode,
  PhaseOutcomeVerdict,
  PhaseUnchangedDeclaration,
} from "./contracts";
export { evaluatePhaseOutcome, remainingWriteTargets } from "./helpers/EvaluatePhaseOutcome";
export type {
  EvaluatePhaseOutcomeInput,
  RecordedCommandRun,
} from "./helpers/EvaluatePhaseOutcome";
export {
  commandLineSatisfies,
  latestDeclaredRun,
  commandLinesEquivalent,
  expectedVerifyExit,
  isHollowPackageManagerCommand,
  normalizeCommandLine,
  shellWords,
  verifyRunMeetsExpectation,
} from "./helpers/VerifyEvidence";

export {
  clipTaskTitle,
  isTerminalTaskStatus,
  isValidStatusTransition,
} from "./flow/steps/1-apply-update";

export {
  collectConcretePlanStepCandidates,
  resolveActivePlanPhaseId,
  verificationStepsOwnedByPhase,
} from "./helpers/DerivePlanTasks";
export { taskNeedsVerifyEvidence } from "./helpers/BindTaskEvidence";
export {
  commandProgramKey,
  environmentBlockScope,
  isEnvironmentLimitedRow,
} from "./helpers/EnvironmentBlockScope";
