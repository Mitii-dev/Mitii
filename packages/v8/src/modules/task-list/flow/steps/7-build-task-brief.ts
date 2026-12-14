import type { TaskBrief, TaskItem, TaskList } from "../../contracts";
import { taskBriefSchema } from "../../contracts";

/** Build the active work brief from the live list. */
export function buildTaskBrief(taskList: TaskList | undefined): TaskBrief | undefined {
  const active =
    taskList?.items.find((item) => item.status === "active") ??
    taskList?.items.find((item) => item.status === "pending");
  if (!active) {
    return undefined;
  }
  return taskBriefSchema.parse(toBrief(active));
}

function toBrief(item: TaskItem): TaskBrief {
  return {
    id: item.id,
    title: item.title,
    ...(item.phaseId ? { phaseId: item.phaseId } : {}),
    ...(item.actionSummary ? { actionSummary: item.actionSummary } : {}),
    ...(item.doneWhen ? { doneWhen: item.doneWhen } : {}),
    ...(item.verify ? { verify: item.verify } : {}),
    ...(item.write ? { write: item.write } : {}),
    ...(item.mustRead ? { mustRead: item.mustRead } : {}),
    ...(item.affected ? { affected: item.affected } : {}),
    ...(item.likelyModify ? { likelyModify: item.likelyModify } : {}),
  };
}
