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
      }
    }
    lines.push("</task_list>");
    return lines.join("\n");
  }
  const lines = [
    "<task_list trust=\"instruction\">",
    options?.hasPlanArtifact
      ? "Live working list derived from the approved plan. Prefer patch by id to mark plan steps done; do not replace with a parallel invented checklist."
      : "Live working list for this run. Use update_todos to keep it current as soon as the work is concrete.",
    options?.hasPlanArtifact
      ? "If the list is empty, follow Change/Verify steps on the approved plan — do not invent rows with update_todos."
      : "If this is a multi-step run and the list is empty after the first read/diagnose tool turn, call update_todos type=replace with concrete titles naming a file, failure, or behavior.",
    "Keep exactly one item active. Before finishing a slice, patch the active item to done and the next pending item to active.",
    "When the user says Continue or asks to finish the remaining checklist, complete every open item this turn before stopping. Stop early only for a hard blocker. Phase Continue (next phase) is the intentional human gate — not each checklist row.",
    "Prefer short titles (~5–7 words) that still name a concrete file, failure, or behavior.",
    "Do not copy Discover/Change/Verify process labels into titles. If a plan-derived list is still process-shaped, replace it with type=replace and items (or todos) using title (or content); otherwise prefer patch by id.",
    "Do not mark remaining items done just because the turn is ending. Skip update_todos only for trivial single-step work.",
  ];
  for (const item of taskList.items) {
    lines.push(`- [${STATUS_MARK[item.status]}] ${item.id}: ${item.title}`);
    if (item.status === "active") {
      for (const line of activeWorkingSetLines(item)) {
        lines.push(line);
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
  const checklist = serializeWorkingSetChecklistLines(taskList);
  if (checklist.length === 0) {
    return undefined;
  }
  return [
    WORKING_SET_MARKER,
    ...checklist,
    "</working_set>",
  ].join("\n");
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
    "No live working list yet. Once the task is clear, immediately call update_todos with type=replace and capture both explicit requirements and implied follow-through (tests, callers, verification).",
    "If this is a multi-step run, do that after the first read/diagnose tool turn at latest.",
    "Each title must name a concrete file, failure, or user-visible behavior.",
    "Do not copy Discover/Change/Verify process labels or skill playbook bullets into titles.",
    "Keep exactly one item active. Before finishing a slice, patch the active item to done and the next pending item to active.",
    "When the user says Continue or asks to finish the remaining checklist, complete every open item this turn before stopping. Stop early only for a hard blocker.",
    "Skip update_todos only for trivial single-step work.",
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
