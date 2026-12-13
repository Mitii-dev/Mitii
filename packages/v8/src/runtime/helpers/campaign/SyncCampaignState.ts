/**
 * Keep store.campaignState aligned with plan + live desk.
 */

import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import {
  advanceCampaignPhase,
  buildCampaignState,
  type CampaignState,
} from "./CampaignState";

export type CampaignStore = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

/**
 * After materialize / refill / finish: refresh campaignState on the store.
 * When the desk drains, advances activePhaseId to the next heavy unit.
 */
export function syncCampaignStateOnStore(input: {
  store: CampaignStore;
  plan?: PlanArtifact;
  taskList?: TaskList | null;
  completedStepIds?: readonly string[];
}): { campaign?: CampaignState; advanced: boolean; reasonCodes: string[] } {
  const plan =
    input.plan ?? input.store.getSlice<PlanArtifact>("planArtifact");
  if (!plan?.phases?.length) {
    input.store.setSlice("campaignState", undefined);
    input.store.setSlice("activePhaseId", undefined);
    return { advanced: false, reasonCodes: ["campaign_cleared_no_plan"] };
  }

  const taskList =
    input.taskList !== undefined
      ? input.taskList
      : input.store.getSlice<TaskList>("taskList");
  const completedStepIds =
    input.completedStepIds ??
    input.store.getSlice<string[]>("completedPlanStepIds") ??
    [];

  const prior = input.store.getSlice<CampaignState>("campaignState");
  const deskOpen = Boolean(
    taskList?.items.some(
      (item) => item.status === "pending" || item.status === "active",
    ),
  );

  const openPhaseId = taskList?.items.find(
    (item) =>
      (item.status === "pending" || item.status === "active") && item.phaseId,
  )?.phaseId;

  let campaign = buildCampaignState({
    plan,
    taskList,
    completedStepIds,
    preferredPhaseId: openPhaseId ?? prior?.activePhaseId,
  });

  let advanced = false;
  if (prior && !deskOpen && campaign) {
    const next = advanceCampaignPhase({
      plan,
      current: prior,
      completedStepIds,
      taskList,
    });
    if (next && next.activePhaseId !== prior.activePhaseId) {
      campaign = next;
      advanced = true;
    }
  }
  if (
    prior &&
    campaign &&
    campaign.activePhaseId !== prior.activePhaseId
  ) {
    campaign = {
      ...campaign,
      completedPhaseIds: [
        ...new Set([
          ...prior.completedPhaseIds,
          ...campaign.completedPhaseIds,
          prior.activePhaseId,
        ]),
      ],
    };
    advanced = true;
  }

  if (!campaign) {
    input.store.setSlice("campaignState", undefined);
    input.store.setSlice("activePhaseId", undefined);
    return { advanced: false, reasonCodes: ["campaign_complete"] };
  }

  input.store.setSlice("campaignState", campaign);
  input.store.setSlice("activePhaseId", campaign.activePhaseId);
  return {
    campaign,
    advanced,
    reasonCodes: [
      advanced ? "campaign_phase_advanced" : "campaign_state_synced",
    ],
  };
}
