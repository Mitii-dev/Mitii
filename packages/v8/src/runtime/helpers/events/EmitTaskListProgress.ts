import { taskListSchema, type TaskList } from "../../../modules/task-list";
import { sliceProgressFields } from "../parity/SliceProgressFields";
import type { RuntimeEventSink } from "./RuntimeEventChannel";

/** Publish live desk and host phase progress while execute is still running. */
export function emitTaskListProgress(input: {
  sink: RuntimeEventSink | undefined;
  runId: string;
  store: {
    getSlice: <T>(key: string) => T | undefined;
  };
}): void {
  if (!input.sink) return;
  const taskList = input.store.getSlice<TaskList>("taskList");
  if (!taskList?.items.length) return;
  const parsed = taskListSchema.safeParse(taskList);
  if (!parsed.success) return;
  const fields = sliceProgressFields(input.store);
  const progress = fields.progress;
  const completedPlanStepIds = input.store.getSlice<string[]>("completedPlanStepIds");
  const active = parsed.data.items.find((item) => item.status === "active");
  input.sink.push({
    type: "task_list_updated",
    runId: input.runId,
    source: parsed.data.source,
    completedCount: parsed.data.items.filter((item) => item.status === "done").length,
    totalCount: parsed.data.items.length,
    ...(active ? { activeId: active.id } : {}),
    ...(progress
      ? {
          planCompletedCount: progress.planCompletedCount,
          planTotalCount: progress.planTotalCount,
        }
      : {}),
    ...(completedPlanStepIds && completedPlanStepIds.length > 0
      ? { completedPlanStepIds: completedPlanStepIds.slice(0, 80) }
      : {}),
    ...(progress?.activePhaseId ? { activePhaseId: progress.activePhaseId } : {}),
    ...(progress?.completedPhaseIds
      ? { completedPhaseIds: progress.completedPhaseIds.slice(0, 24) }
      : {}),
    ...(progress?.phaseStatus === "running" ||
    progress?.phaseStatus === "paused" ||
    progress?.phaseStatus === "blocked" ||
    progress?.phaseStatus === "done"
      ? { phaseStatus: progress.phaseStatus }
      : {}),
    ...(progress?.phases
      ? {
          phases: progress.phases.slice(0, 24).map((phase) => ({
            id: phase.id,
            name: phase.name,
            status: phase.status,
          })),
        }
      : {}),
    taskList: parsed.data,
    at: new Date().toISOString(),
  });
}
