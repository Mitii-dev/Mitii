import { TASK_LIST_SCHEMA_VERSION } from "../../constants";
import type { TaskItem, TaskItemStatus, TaskList } from "../../contracts";
import { taskListSchema } from "../../contracts";
import { TASK_LIST_POLICY } from "../../rules";

const STATUS_MARK: Record<TaskItemStatus, string> = {
  pending: " ",
  active: ">",
  done: "x",
  skipped: "-",
  blocked: "!",
};

const MARK_STATUS: Record<string, TaskItemStatus> = {
  " ": "pending",
  "": "pending",
  ">": "active",
  x: "done",
  X: "done",
  "-": "skipped",
  "!": "blocked",
};

const OPEN_STATUS = new Set<TaskItemStatus>(
  TASK_LIST_POLICY.workingSetOpenStatuses,
);

/**
 * Serialize a task list to markdown checkboxes.
 */
export function serializeTaskListMarkdown(taskList: TaskList): string {
  const heading = taskList.title?.trim() || "Task list";
  const lines = [
    `# ${heading}`,
    "",
    "<!-- Edit checkboxes: [ ] pending, [>] active, [x] done, [-] skipped, [!] blocked -->",
    "",
  ];
  for (const item of taskList.items) {
    lines.push(`- [${STATUS_MARK[item.status]}] ${item.title}`);
  }
  return `${lines.join("\n")}\n`;
}

export type TaskListSerializeOptions = {
  /**
   * When false (plan mode / plan route), never instruct the model to call
   * `update_todos` — desk is derived at Build (W3b / D7).
   */
  allowTodoTool?: boolean;
  /** True when a carried / sealed PlanArtifact owns progress. */
  hasPlanArtifact?: boolean;
};

/**
 * Compact prompt form used by Agent Engine system text.
 */
export function serializeTaskListForPrompt(
  taskList: TaskList,
  options?: TaskListSerializeOptions,
): string {
  const allowTodoTool = options?.allowTodoTool !== false;
  if (taskList.items.length === 0) {
    return serializeTaskListGuidance(undefined, options);
  }
  if (!allowTodoTool) {
    const lines = [
      "<task_list trust=\"instruction\">",
      "Plan-mode checklist (read-only). Do not call update_todos — progress lives in the plan MD; Build derives the execute desk.",
      "Keep exactly one item active for display only.",
    ];
    for (const item of taskList.items) {
      lines.push(`- [${STATUS_MARK[item.status]}] ${item.id}: ${item.title}`);
      if (item.status === "active") {
        for (const line of activeWorkingSetLines(item)) {
          lines.push(line);
        }
        if (item.actionSummary) {
          lines.push(`  action: ${item.actionSummary}`);
        }
        if (item.doneWhen) {
          lines.push(`  done when: ${item.doneWhen}`);
        }
        if (item.verify) {
          lines.push(`  verify: ${item.verify}`);
        }
      }
    }
    lines.push("</task_list>");
    return lines.join("\n");
  }
  const lines = [
    "<task_list trust=\"instruction\">",
    "Runtime owns progress from evidence. Do not call update_todos to mark work done or to invent a parallel checklist.",
    "Execute the active brief. Stay on it until its done-when holds or a hard blocker appears.",
    "Do not mark remaining items done just because the turn is ending.",
  ];
  for (const item of taskList.items) {
    lines.push(`- [${STATUS_MARK[item.status]}] ${item.id}: ${item.title}`);
    if (item.status === "active") {
      for (const line of activeWorkingSetLines(item)) {
        lines.push(line);
      }
      if (item.actionSummary) {
        lines.push(`  action: ${item.actionSummary}`);
      }
      if (item.doneWhen) {
        lines.push(`  done when: ${item.doneWhen}`);
      }
      if (item.verify) {
        lines.push(`  verify: ${item.verify}`);
      }
    }
  }
  lines.push("</task_list>");
  return lines.join("\n");
}

export const WORKING_SET_MARKER = '<working_set trust="instruction">';

/**
 * Open checklist rows only (pending / active / blocked). Terminal done/skipped
 * rows are omitted so loop reinjection after compaction cannot revive finished work.
 */
export function serializeWorkingSetChecklistLines(taskList?: TaskList): string[] {
  if (!taskList || taskList.items.length === 0) {
    return [];
  }
  const openItems = taskList.items.filter((item) =>
    OPEN_STATUS.has(item.status),
  );
  if (openItems.length === 0) {
    return [];
  }
  const lines = [
    "Live checklist. Active row is the current batch — load its write files before patching.",
  ];
  for (const item of openItems) {
    const suffix =
      item.status === "active"
        ? activeWorkingSetLines(item)
            .map((line) => line.trim())
            .join(" ")
        : "";
    lines.push(
      `- [${STATUS_MARK[item.status]}] ${item.id}: ${item.title}${
        suffix ? ` ${suffix}` : ""
      }`,
    );
  }
  return lines;
}

/**
 * Trailing live table for the model loop. Compaction may drop this; Engine
 * re-upserts it at the end of messages before each model call.
 * Only open items are reinjected (done/skipped stay out of the loop context).
 */
export function serializeWorkingSetForLoop(taskList?: TaskList): string | undefined {
  const lines = serializeWorkingSetBriefLines(taskList);
  if (lines.length === 0) {
    return undefined;
  }
  return [
    WORKING_SET_MARKER,
    ...lines,
    "</working_set>",
  ].join("\n");
}

/** Active brief plus progress ids. Terminal lists emit nothing. */
export function serializeWorkingSetBriefLines(taskList?: TaskList): string[] {
  if (!taskList || taskList.items.length === 0) {
    return [];
  }
  const open = taskList.items.filter((item) => OPEN_STATUS.has(item.status));
  if (open.length === 0) {
    return [];
  }
  const active = open.find((item) => item.status === "active") ?? open[0]!;
  const progress = taskList.items
    .map((item) => `${item.id}:${item.status}`)
    .slice(0, 12);
  return [
    `Active task: ${active.title}`,
    ...(active.actionSummary ? [`Action: ${active.actionSummary}`] : []),
    ...(active.doneWhen ? [`Done when: ${active.doneWhen}`] : []),
    ...(active.verify ? [`Verify: ${active.verify}`] : []),
    ...activeWorkingSetLines(active).map((line) => line.trim()),
    `Progress: ${progress.join(", ")}`,
  ];
}

function activeWorkingSetLines(item: TaskItem): string[] {
  const lines: string[] = [];
  if (item.write && item.write.length > 0) {
    lines.push(`  write: ${item.write.join(", ")}`);
  }
  if (item.mustRead && item.mustRead.length > 0) {
    lines.push(`  need: ${item.mustRead.join(", ")}`);
  }
  if (item.affected && item.affected.length > 0) {
    lines.push(`  affected: ${item.affected.join(", ")}`);
  }
  return lines;
}

/**
 * Prompt block when a list exists, or standing guidance so Agent creates one.
 * Plan mode / carried-plan execute must not pressure `update_todos` (W3b).
 */
export function serializeTaskListGuidance(
  taskList?: TaskList,
  options?: TaskListSerializeOptions,
): string {
  if (taskList && taskList.items.length > 0) {
    return serializeTaskListForPrompt(taskList, options);
  }
  const allowTodoTool = options?.allowTodoTool !== false;
  if (!allowTodoTool) {
    return [
      "<task_list trust=\"instruction\">",
      "Plan mode: do not call update_todos. Research, draft the plan MD, then stop for host Build.",
      "</task_list>",
    ].join("\n");
  }
  if (options?.hasPlanArtifact) {
    return [
      "<task_list trust=\"instruction\">",
      "No live desk yet. Follow the approved plan Change/Verify steps; the host derives the checklist at Build.",
      "Do not call update_todos to invent a parallel checklist while a PlanArtifact is carried.",
      "</task_list>",
    ].join("\n");
  }
  return [
    "<task_list trust=\"instruction\">",
    "Runtime seeds the work brief for this ask. Do not call update_todos to create or advance the checklist.",
    "Follow the active brief until its done-when holds or a hard blocker appears.",
    "</task_list>",
  ].join("\n");
}

export function parseTaskListMarkdown(
  text: string,
  source: TaskList["source"] = "user",
): TaskList | undefined {
  const items: TaskItem[] = [];
  let title: string | undefined;
  const lines = text.split(/\r?\n/);

  for (const raw of lines) {
    const heading = raw.match(/^#{1,3}\s+(.+)$/);
    if (heading && !title) {
      const name = heading[1]!.trim();
      if (name && !/^focus chain/i.test(name) && name.toLowerCase() !== "task list") {
        title = name.slice(0, 200);
      }
      continue;
    }
    const match = raw.match(
      /^\s*[-*]\s*\[([ xX>\-!])\]\s+(.+?)\s*$/,
    );
    if (!match) continue;
    const mark = match[1] ?? " ";
    const titleText = match[2]!.trim();
    if (!titleText) continue;
    const status = MARK_STATUS[mark] ?? "pending";
    items.push({
      id: `task-${items.length + 1}`,
      title: titleText.slice(0, 200),
      status,
    });
    if (items.length >= 8) break;
  }

  if (items.length === 0) return undefined;

  const parsed = taskListSchema.safeParse({
    schemaVersion: TASK_LIST_SCHEMA_VERSION,
    source,
    ...(title ? { title } : {}),
    items: ensureSingleActive(items),
  });
  return parsed.success ? parsed.data : undefined;
}

function ensureSingleActive(items: TaskItem[]): TaskItem[] {
  let seenActive = false;
  return items.map((item) => {
    if (item.status !== "active") return item;
    if (seenActive) {
      return { ...item, status: "pending" };
    }
    seenActive = true;
    return item;
  });
}
