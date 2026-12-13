import type { TaskList } from "../contracts";

export {
  parseTaskListMarkdown,
  serializeTaskListForPrompt,
  serializeTaskListGuidance,
  serializeTaskListMarkdown,
  serializeWorkingSetForLoop,
  serializeWorkingSetBriefLines,
  serializeWorkingSetChecklistLines,
  WORKING_SET_MARKER,
} from "../flow/steps/5-serialize";
export type { TaskListSerializeOptions } from "../flow/steps/5-serialize";
export {
  collectCompletedTaskPaths,
  extractDiagnosticCodeHint,
  itemMentionsAnyPath,
  itemWriteTargetsMatchChangedFiles,
  normalizeTaskPath,
  taskItemPaths,
  taskPathsMatch,
} from "../flow/steps/6-task-item-paths";

export function taskListProgress(taskList: TaskList): {
  completedCount: number;
  totalCount: number;
  activeId?: string;
} {
  const completedCount = taskList.items.filter(
    (item) => item.status === "done",
  ).length;
  const active = taskList.items.find((item) => item.status === "active");
  return {
    completedCount,
    totalCount: taskList.items.length,
    ...(active ? { activeId: active.id } : {}),
  };
}
