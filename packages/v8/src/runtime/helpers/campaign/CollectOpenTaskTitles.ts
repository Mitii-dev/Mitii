import type { TaskList } from "../../../modules/task-list";

/** Remaining open titles for a partial campaign ending; blocked rows name their blocker. */
export function collectOpenTaskTitles(
  taskList: TaskList | undefined,
): string[] {
  return (
    taskList?.items
      .filter(
        (item) =>
          item.status === "pending" ||
          item.status === "active" ||
          item.status === "blocked",
      )
      .filter((item) => Boolean(item.title?.trim()))
      .map((item) => {
        if (item.status !== "blocked") return item.title;
        const detail = item.detail?.trim();
        return detail ? `${item.title} (blocked: ${detail})` : `${item.title} (blocked)`;
      })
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
