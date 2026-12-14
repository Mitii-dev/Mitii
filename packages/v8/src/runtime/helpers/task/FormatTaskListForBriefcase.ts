/**
 * TaskList → Briefcase workingMaterials text (S11-TASK / S11-BRIEF).
 * Module owns serialize; runtime only invokes.
 */

import {
  serializeWorkingSetForLoop,
  type TaskList,
  type TaskListSerializeOptions,
} from "../../../modules/task-list";
import {
  carryTaskBrief,
  type CarryTaskBriefAllocation,
  type CarryTaskBriefContext,
} from "../campaign/CarryTaskBrief";

export interface FormatTaskListForBriefcaseResult {
  /** Full prompt block (instruction trust). */
  promptBlock?: string;
  /** Compact open-items reinject for volatile suffix. */
  workingSet?: string;
  reasonCodes: string[];
}

export function formatTaskListForBriefcase(
  taskList: TaskList | undefined,
  options?: TaskListSerializeOptions & {
    allocation?: CarryTaskBriefAllocation;
    nextPhaseTitle?: string;
    briefContext?: CarryTaskBriefContext;
  },
): FormatTaskListForBriefcaseResult {
  if (!taskList || taskList.items.length === 0) {
    return { reasonCodes: ["briefcase_task_list_empty"] };
  }
  const brief = carryTaskBrief(
    taskList,
    options?.allocation,
    options?.nextPhaseTitle,
    options?.briefContext,
  );
  const promptBlock = brief
    ? `<task_brief trust="instruction">\n${brief}\n</task_brief>`
    : undefined;
  const workingSet = serializeWorkingSetForLoop(taskList);
  return {
    promptBlock,
    ...(workingSet ? { workingSet } : {}),
    reasonCodes: [
      "briefcase_task_list_attached",
      ...(options?.allowTodoTool === false
        ? ["briefcase_task_list_plan_no_update_todos"]
        : []),
    ],
  };
}
