import { z } from "zod";

import { planningDepthSchema } from "../../../modules/decision-policy";

export const TASK_SIZE_BANDS = ["small", "medium", "large"] as const;
export const TASK_SIZE_SOURCES = [
  "officer",
  "agent",
  "tripwire",
  "default",
] as const;
export const RUN_OUTCOME_CLASSES = [
  "completed",
  "model_fault",
  "runtime_bug",
  "environment",
  "budget_exhausted",
] as const;

export const taskSizeBandSchema = z.enum(TASK_SIZE_BANDS);
export const taskSizeSourceSchema = z.enum(TASK_SIZE_SOURCES);
export const runOutcomeClassSchema = z.enum(RUN_OUTCOME_CLASSES);

export type TaskSizeBand = z.infer<typeof taskSizeBandSchema>;
export type TaskSizeSource = z.infer<typeof taskSizeSourceSchema>;
export type RunOutcomeClass = z.infer<typeof runOutcomeClassSchema>;

export const taskSizeHistoryEntrySchema = z
  .object({
    band: taskSizeBandSchema,
    source: taskSizeSourceSchema,
    reason: z.string().min(1).max(200),
  })
  .strict();

export const taskSizeStateSchema = z
  .object({
    band: taskSizeBandSchema,
    source: taskSizeSourceSchema,
    history: z.array(taskSizeHistoryEntrySchema).max(8).default([]),
  })
  .strict();

export type TaskSizeState = z.infer<typeof taskSizeStateSchema>;

export const runReliabilitySchema = z
  .object({
    plateId: z.string().min(1).max(80).optional(),
    planningDepth: planningDepthSchema.optional(),
    planGate: z.enum(["none", "required_before_execute"]).optional(),
    taskBand: taskSizeBandSchema.optional(),
    taskSizeSource: taskSizeSourceSchema.optional(),
    promotionHistory: z.array(taskSizeHistoryEntrySchema).max(8).optional(),
    outcomeClass: runOutcomeClassSchema.optional(),
  })
  .strict();

export type RunReliability = z.infer<typeof runReliabilitySchema>;

const BAND_RANK: Record<TaskSizeBand, number> = {
  small: 0,
  medium: 1,
  large: 2,
};

export function isTaskSizeBand(value: unknown): value is TaskSizeBand {
  return value === "small" || value === "medium" || value === "large";
}

export function taskSizeRank(band: TaskSizeBand): number {
  return BAND_RANK[band];
}

/** Officer size is trusted only when the ballot named a band. */
export function initialTaskSize(input: {
  taskBand?: string;
  officerSetBand?: boolean;
}): TaskSizeState {
  const named = isTaskSizeBand(input.taskBand) ? input.taskBand : undefined;
  const source: TaskSizeSource =
    input.officerSetBand === false || named == null ? "default" : "officer";
  const resolved = source === "default" ? "medium" : named ?? "medium";
  return {
    band: resolved,
    source,
    history: [
      {
        band: resolved,
        source,
        reason: source === "default" ? "task_size_defaulted" : "task_size_officer",
      },
    ],
  };
}

export function raiseTaskSize(
  current: TaskSizeState,
  next: TaskSizeBand,
  source: TaskSizeSource,
  reason: string,
): TaskSizeState | undefined {
  if (taskSizeRank(next) <= taskSizeRank(current.band)) return undefined;
  return {
    band: next,
    source,
    history: [
      ...current.history,
      { band: next, source, reason: reason.slice(0, 200) },
    ].slice(-8),
  };
}
