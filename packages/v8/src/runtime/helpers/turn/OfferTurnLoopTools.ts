import type { TaskList } from "../../../modules/task-list";
import { activeExecutionTask } from "../campaign/OpenTaskReminder";
import {
  collectOpenTaskTitles,
  findBlockedTask,
} from "../campaign/CollectOpenTaskTitles";
import { PHASE_OUTCOME_TOOL_NAME } from "../../tools/PhaseOutcomeTool";
import { REVISE_TASK_SIZE_TOOL_NAME } from "../../tools/ReviseTaskSizeTool";
import type { TaskSizeState } from "../reliability/RunReliability";

/**
 * Every row of a non-empty task list is settled (environment-limited rows
 * count as settled) and none waits on the user.
 */
export function campaignSettled(taskList: TaskList | undefined): boolean {
  return (
    (taskList?.items.length ?? 0) > 0 &&
    collectOpenTaskTitles(taskList).length === 0 &&
    !findBlockedTask(taskList)
  );
}

export function offerTurnLoopTools(input: {
  packedTools: readonly string[];
  writeCapable: boolean;
  taskList?: TaskList;
  planningDepth?: string;
  taskSize?: TaskSizeState;
}): string[] {
  if (campaignSettled(input.taskList)) return [];
  const tools = [...input.packedTools];
  if (input.writeCapable && activeExecutionTask(input.taskList)) {
    tools.push(PHASE_OUTCOME_TOOL_NAME);
  }
  if (
    input.writeCapable &&
    input.taskSize &&
    input.taskSize.band !== "large" &&
    (input.planningDepth === "none" || input.planningDepth === "internal")
  ) {
    tools.push(REVISE_TASK_SIZE_TOOL_NAME);
  }
  return tools;
}
