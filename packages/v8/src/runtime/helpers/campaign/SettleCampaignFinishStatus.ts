import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import {
  resolveCampaignFinishStatus,
} from "./FinishTaskCampaign";

type FinishStatus = ReturnType<typeof resolveCampaignFinishStatus>;

/** Recompute finish status after evidence settle and desk updates. */
export function settleCampaignFinishStatus(input: {
  finishStatus: FinishStatus;
  cancelling: boolean;
  suspendContinue: boolean;
  blockedRunner: boolean;
  taskList?: TaskList;
  phaseStatus?: string;
  plan?: PlanArtifact;
  completedStepIds?: readonly string[];
}): FinishStatus {
  if (
    input.finishStatus !== "completed" &&
    input.finishStatus !== "partially_completed"
  ) {
    return input.finishStatus;
  }
  return resolveCampaignFinishStatus({
    cancelling: input.cancelling,
    suspendContinue: input.suspendContinue,
    blockedRunner: input.blockedRunner,
    taskList: input.taskList,
    phaseStatus: input.phaseStatus,
    plan: input.plan,
    completedStepIds: input.completedStepIds,
  });
}
