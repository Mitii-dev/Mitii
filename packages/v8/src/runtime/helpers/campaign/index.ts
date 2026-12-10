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
