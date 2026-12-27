import type { TaskList } from "../../../modules/task-list";
import {
  appendCampaignEnding,
  finishTaskCampaign,
  type CloseoutVerifyVerdict,
} from "./FinishTaskCampaign";
import { findBlockedTask } from "./CollectOpenTaskTitles";

export function assembleCampaignEndingAnswer(input: {
  answer: string | undefined;
  status: string;
  phaseStatus?: string;
  phaseName?: string;
  taskList?: TaskList;
  completeList?: TaskList;
  changedFiles?: readonly string[];
  verifyNote?: string;
  verifyVerdict?: CloseoutVerifyVerdict;
  remainingTitles?: readonly string[];
}): string | undefined {
  const blockedItem = findBlockedTask(input.taskList);
  return appendCampaignEnding(input.answer, {
    status: input.status,
    phaseStatus: input.phaseStatus,
    phaseName: input.phaseName,
    blocked: Boolean(blockedItem),
    blockedTitle: blockedItem?.title,
    blockedDetail: blockedItem?.detail,
    complete: finishTaskCampaign(input.completeList ?? input.taskList).complete,
    changedFiles: input.changedFiles,
    verifyNote: input.verifyNote,
    ...(input.verifyVerdict ? { verifyVerdict: input.verifyVerdict } : {}),
    remainingTitles: input.remainingTitles,
  });
}
