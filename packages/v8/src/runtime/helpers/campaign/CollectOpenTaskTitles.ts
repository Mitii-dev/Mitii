import type { TaskList } from "../../../modules/task-list";

/** Remaining open titles for a partial campaign ending. */
export function collectOpenTaskTitles(
  taskList: TaskList | undefined,
): string[] {
  return (
    taskList?.items
      .filter((item) => item.status === "pending" || item.status === "active")
      .map((item) => item.title)
      .filter((title): title is string => Boolean(title?.trim()))
      .slice(0, 12) ?? []
  );
}

export function findBlockedTask(
  taskList:
    | { items?: Array<{ status?: string; title?: string; detail?: string }> }
    | undefined,
): { title?: string; detail?: string } | undefined {
  return taskList?.items?.find((item) => item.status === "blocked");
}
