import {
  mergeMutationEvidence,
  mutationsFromChangedPaths,
  remainingWriteTargets,
  taskNeedsVerifyEvidence,
  type TaskItem,
  type TaskList,
} from "../../../modules/task-list";
import type { RuntimeModelMessage } from "../../ports/RuntimeModelPort";
import type { ActiveTaskEvidence } from "../task/ActiveTaskEvidence";
import { PHASE_OUTCOME_TOOL_NAME } from "../../tools/PhaseOutcomeTool";
import {
  phaseAllocationExhausted,
  type PhaseAllocationState,
} from "./PhaseAllocation";

/**
 * Typed reminders when the model ends a turn with no tool call while the
 * active phase is still open. Counted per task id for the life of the
 * campaign (persisted in the store), so resumes and phase re-entry cannot
 * restart the bound. No prose is inspected: the model reports blockers
 * through `record_phase_outcome`, never in free text.
 */
export const MAX_OPEN_TASK_REMINDERS = 6;
export const OPEN_TASK_REMINDERS_SLICE = "openTaskReminders" as const;

export type OpenTaskReminderCounts = Record<string, number>;

export function activeExecutionTask(
  taskList: TaskList | undefined,
): TaskItem | undefined {
  if (!taskList) return undefined;
  if (taskList.purpose === "discovery" || taskList.source === "discovery") {
    return undefined;
  }
  return taskList.items.find((item) => item.status === "active");
}

export function shouldRemindOpenTask(input: {
  writeCapable: boolean;
  counts: OpenTaskReminderCounts | undefined;
  taskList?: TaskList;
  allocation?: PhaseAllocationState;
  nowMs?: number;
}): boolean {
  if (!input.writeCapable) return false;
  const active = activeExecutionTask(input.taskList);
  if (!active) return false;
  if ((input.counts?.[active.id] ?? 0) >= MAX_OPEN_TASK_REMINDERS) return false;
  if (
    input.allocation &&
    phaseAllocationExhausted(input.allocation, input.nowMs)
  ) {
    return false;
  }
  return true;
}

export function recordOpenTaskReminder(
  counts: OpenTaskReminderCounts | undefined,
  taskId: string,
): OpenTaskReminderCounts {
  return { ...(counts ?? {}), [taskId]: (counts?.[taskId] ?? 0) + 1 };
}

export function openTaskReminderMessage(input: {
  taskList?: TaskList;
  remainingPaths?: readonly string[];
}): string {
  const active = activeExecutionTask(input.taskList);
  const title = active?.title?.trim() || "the active phase";
  const lines = [`Phase still open: ${title}.`];
  if (active && taskNeedsVerifyEvidence(active)) {
    lines.push(
      "Run the phase verification command, then call " +
        `${PHASE_OUTCOME_TOOL_NAME} with outcome=complete and verifiedBy set to the exact command line.`,
    );
  } else {
    if (input.remainingPaths && input.remainingPaths.length > 0) {
      lines.push(
        `Write targets without an edit: ${input.remainingPaths.slice(0, 8).join(", ")}.`,
      );
    }
    lines.push(
      "Edit them, or call " +
        `${PHASE_OUTCOME_TOOL_NAME} (complete with \`unchanged\` reasons for targets that need no edit, or blocked with the real blocker).`,
    );
  }
  return lines.join("\n");
}

type ReminderStore = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

/**
 * When the model stopped talking with the active phase still open, count the
 * reminder and return the messages to append (clipped echo + typed reminder).
 */
export function planOpenTaskReminder(input: {
  store: ReminderStore;
  writeCapable: boolean;
  assistantText: string;
}): RuntimeModelMessage[] | undefined {
  const { store } = input;
  const taskList = store.getSlice<TaskList>("taskList");
  const counts = store.getSlice<OpenTaskReminderCounts>(OPEN_TASK_REMINDERS_SLICE);
  const activeRow = activeExecutionTask(taskList);
  if (
    !activeRow ||
    !shouldRemindOpenTask({
      writeCapable: input.writeCapable,
      counts,
      taskList,
      allocation: store.getSlice<PhaseAllocationState>("phaseAllocation"),
    })
  ) {
    return undefined;
  }
  const evidence = store.getSlice<ActiveTaskEvidence>("activeTaskEvidence") ?? {};
  const remainingPaths = remainingWriteTargets({
    item: activeRow,
    mutations: mergeMutationEvidence(
      evidence.mutations,
      mutationsFromChangedPaths([
        ...(store.getSlice<string[]>("changedFiles") ?? []),
        ...(store.getSlice<string[]>("mutatedPaths") ?? []),
      ]),
    ),
  });
  store.setSlice(
    OPEN_TASK_REMINDERS_SLICE,
    recordOpenTaskReminder(counts, activeRow.id),
  );
  return [
    { role: "assistant", content: input.assistantText.slice(0, 1_200) },
    { role: "user", content: openTaskReminderMessage({ taskList, remainingPaths }) },
  ];
}
