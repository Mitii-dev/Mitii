import type { TaskList } from "../../../modules/task-list";
import { activeExecutionTask } from "../campaign/OpenTaskReminder";
import { PHASE_OUTCOME_TOOL_NAME } from "../../tools/PhaseOutcomeTool";
import { REVISE_TASK_SIZE_TOOL_NAME } from "../../tools/ReviseTaskSizeTool";
import type { TaskSizeState } from "../reliability/RunReliability";

export function offerTurnLoopTools(input: {
  packedTools: readonly string[];
  writeCapable: boolean;
  taskList?: TaskList;
  planningDepth?: string;
  taskSize?: TaskSizeState;
}): string[] {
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
