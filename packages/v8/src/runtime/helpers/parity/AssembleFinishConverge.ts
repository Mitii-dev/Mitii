/**
 * W10 — build optional converge report for completed agent finishes.
 */

import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { ConvergeReport } from "../../contracts/output/ConvergeReport";
import type { RuntimeVerifySketch } from "../../contracts/output/RuntimeRunResult";
import type { CampaignState } from "../campaign/CampaignState";
import { buildConvergeReport } from "../plan/BuildConvergeReport";
import { isVerifyRepairDesk } from "../task/SealVerifyRepairDesk";

export function assembleFinishConverge(input: {
  finishStatus: string;
  mode?: string;
  store: {
    getSlice: <T>(key: string) => T | undefined;
  };
  changedFiles: readonly string[];
  verifySketch?: RuntimeVerifySketch;
  deskOpen: boolean;
}): ConvergeReport | undefined {
  if (input.finishStatus !== "completed") return undefined;

  const plan = input.store.getSlice<PlanArtifact>("planArtifact");
  const campaign = input.store.getSlice<CampaignState>("campaignState");
  const taskList = input.store.getSlice<TaskList>("taskList");

  return buildConvergeReport({
    plan,
    completedPlanStepIds:
      input.store.getSlice<string[]>("completedPlanStepIds") ?? [],
    campaign,
    taskList,
    changedFiles: [...input.changedFiles],
    verify: input.verifySketch,
    enabled: input.mode === "agent",
    deskOpen: input.deskOpen,
    verifyRepairDesk: isVerifyRepairDesk(taskList),
    campaignActive: Boolean(campaign?.activePhaseId),
  });
}
