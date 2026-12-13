/**
 * Campaign pointer + getPhase mini-packs for execute (W8 / D16).
 */
export {
  CAMPAIGN_STATE_SCHEMA_VERSION,
  campaignStateSchema,
  buildCampaignState,
  advanceCampaignPhase,
  isCampaignState,
} from "./CampaignState";
export type { CampaignState } from "./CampaignState";
export { syncCampaignStateOnStore } from "./SyncCampaignState";
export type { CampaignStore } from "./SyncCampaignState";
export {
  PLAN_EXECUTION_PACK_SCHEMA_VERSION,
  planExecutionPackSchema,
  getPhase,
  serializePlanExecutionPack,
} from "./GetPhase";
export type {
  PlanExecutionPack,
  GetPhaseSelector,
} from "./GetPhase";
export { startTaskCampaign } from "./StartTaskCampaign";
export { carryTaskBrief } from "./CarryTaskBrief";
export { buildCarryBriefContext } from "./BuildCarryBriefContext";
export { nextPhaseTitle } from "./NextPhaseTitle";
export { laterPhaseWritePath } from "./LaterPhaseWrite";
export {
  currentPackedPhaseId,
  refreshActivePhasePack,
} from "./RefreshActivePhasePack";
export {
  notebookOutcomesFromHandoffs,
  notebookOutcomesFromStore,
} from "./NotebookOutcomes";
export { isolateNewAsk, dropLeftoverCampaignFocus } from "./IsolateNewAsk";
export { settleActiveTask } from "./SettleActiveTask";
export type {
  SettleActiveTaskInput,
  SettleActiveTaskResult,
} from "./SettleActiveTask";
export { advanceNextTask } from "./AdvanceNextTask";
export { finishTaskCampaign } from "./FinishTaskCampaign";
export type { FinishTaskCampaignResult } from "./FinishTaskCampaign";
export {
  DEFAULT_PHASE_ALLOCATION,
  startPhaseAllocation,
  recordPhaseAllocation,
  phaseAllocationExhausted,
  pausePhaseAllocation,
  resumePhaseAllocation,
  ensurePhaseAllocation,
  phaseAllocationLimitsFromExecuteBudget,
  planCampaignAllocationLimits,
} from "./PhaseAllocation";
export type {
  PhaseAllocationLimits,
  PhaseAllocationState,
} from "./PhaseAllocation";
