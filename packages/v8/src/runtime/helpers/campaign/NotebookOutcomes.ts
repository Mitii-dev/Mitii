import type { TaskList } from "../../../modules/task-list";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";

export interface NotebookOutcome {
  phaseId: string;
  notes?: string[];
  keyOutcomes?: string[];
}

/** Real notebook outcomes from settled task handoffs, keyed by phase. */
export function notebookOutcomesFromHandoffs(input: {
  handoffs?: readonly TaskHandoffNote[];
  taskList?: TaskList;
}): NotebookOutcome[] {
  const byId = new Map(
    (input.taskList?.items ?? []).map((item) => [item.id, item]),
  );
  const grouped = new Map<string, NotebookOutcome>();
  for (const note of input.handoffs ?? []) {
    const task = byId.get(note.fromTaskId);
    const phaseId = task?.phaseId;
    if (!phaseId) continue;
    const current = grouped.get(phaseId) ?? {
      phaseId,
      notes: [],
      keyOutcomes: [],
    };
    current.notes = [...(current.notes ?? []), note.doneSummary].slice(0, 8);
    current.keyOutcomes = [
      ...(current.keyOutcomes ?? []),
      note.doneSummary,
      ...note.artifactsWritten,
      ...note.blockersRemaining.map((blocker) => `blocked: ${blocker}`),
    ].slice(0, 12);
    grouped.set(phaseId, current);
  }
  return [...grouped.values()];
}

export function notebookOutcomesFromStore(store: {
  getSlice: <T>(key: string) => T | undefined;
}): NotebookOutcome[] {
  return notebookOutcomesFromHandoffs({
    handoffs: store.getSlice<TaskHandoffNote[]>("taskHandoffs"),
    taskList: store.getSlice<TaskList>("taskList"),
  });
}
