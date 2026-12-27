import { z } from "zod";

import {
  TASK_BLOCKED_BY,
  TASK_ITEM_STATUSES,
  TASK_LIST_PURPOSES,
  TASK_LIST_SCHEMA_VERSION,
  TASK_LIST_SOURCES,
} from "../../constants";
import {
  DEFAULT_MAX_TASK_ACTION_CHARS,
  DEFAULT_MAX_TASK_DETAIL_CHARS,
  DEFAULT_MAX_TASK_DONE_WHEN_CHARS,
  DEFAULT_MAX_TASK_ID_CHARS,
  DEFAULT_MAX_TASK_PATH_CHARS,
  DEFAULT_MAX_TASK_PATHS,
  DEFAULT_MAX_TASK_TITLE_CHARS,
  DEFAULT_MAX_TASK_VERIFY_CHARS,
  DEFAULT_MAX_TASK_WRITE_PATHS,
  MAX_TASKS_CAP,
} from "../../defaults";

export const taskItemStatusSchema = z.enum(TASK_ITEM_STATUSES);
export const taskListSourceSchema = z.enum(TASK_LIST_SOURCES);
export const taskListPurposeSchema = z.enum(TASK_LIST_PURPOSES);

export type TaskItemStatus =
  | "pending"
  | "active"
  | "done"
  | "skipped"
  | "blocked";
export type TaskListSource = "plan" | "agent" | "user" | "discovery";
export type TaskListPurpose = "discovery" | "execution";

const taskItemPathSchema = z
  .string()
  .min(1)
  .max(DEFAULT_MAX_TASK_PATH_CHARS);

export const taskItemSchema = z
  .object({
    id: z.string().min(1).max(DEFAULT_MAX_TASK_ID_CHARS),
    title: z.string().min(1).max(DEFAULT_MAX_TASK_TITLE_CHARS),
    status: taskItemStatusSchema,
    detail: z.string().min(1).max(DEFAULT_MAX_TASK_DETAIL_CHARS).optional(),
    /** Optional plan step/phase id this task was derived from. */
    sourceRef: z.string().min(1).max(DEFAULT_MAX_TASK_ID_CHARS).optional(),
    /** Files this row must mutate to settle. From plan step.write (or targetRefs − mustRead). */
    write: z.array(taskItemPathSchema).max(DEFAULT_MAX_TASK_WRITE_PATHS).optional(),
    /** Files to load before writing — never settlement blockers. */
    mustRead: z.array(taskItemPathSchema).max(DEFAULT_MAX_TASK_PATHS).optional(),
    /** Files likely to break after the write. Filled from hop-1 dependents. */
    affected: z.array(taskItemPathSchema).max(DEFAULT_MAX_TASK_PATHS).optional(),
    /** Additional files the plan step expects to edit. */
    likelyModify: z.array(taskItemPathSchema).max(DEFAULT_MAX_TASK_PATHS).optional(),
    actionSummary: z.string().min(1).max(DEFAULT_MAX_TASK_ACTION_CHARS).optional(),
    doneWhen: z.string().min(1).max(DEFAULT_MAX_TASK_DONE_WHEN_CHARS).optional(),
    verify: z.string().min(1).max(DEFAULT_MAX_TASK_VERIFY_CHARS).optional(),
    expectedExit: z.number().int().min(0).max(255).optional(),
    expectOutput: z.string().min(1).max(300).optional(),
    phaseId: z.string().min(1).max(DEFAULT_MAX_TASK_ID_CHARS).optional(),
    /** Evidence that closes this row. Plan rows set this from the phase role. */
    settleOn: z.enum(["writes", "verify"]).optional(),
    /** Set on a blocked row when the engine knows why; hosts must not reopen `environment` rows. */
    blockedBy: z.enum(TASK_BLOCKED_BY).optional(),
  })
  .strict();

export interface TaskItem {
  id: string;
  title: string;
  status: TaskItemStatus;
  detail?: string;
  sourceRef?: string;
  write?: string[];
  mustRead?: string[];
  affected?: string[];
  likelyModify?: string[];
  actionSummary?: string;
  doneWhen?: string;
  verify?: string;
  expectedExit?: number;
  expectOutput?: string;
  phaseId?: string;
  settleOn?: "writes" | "verify";
  blockedBy?: (typeof TASK_BLOCKED_BY)[number];
}

/**
 * Object shape only. `taskListSchema` adds unique-id / single-active checks.
 * Infer `TaskList` from this schema so public .d.ts types stay concrete
 * (`superRefine` emits ZodEffects, which collapses to `any` for some hosts).
 */
export const taskListObjectSchema = z
  .object({
    schemaVersion: z.literal(TASK_LIST_SCHEMA_VERSION),
    source: taskListSourceSchema,
    purpose: taskListPurposeSchema.optional(),
    title: z.string().min(1).max(DEFAULT_MAX_TASK_TITLE_CHARS).optional(),
    items: z.array(taskItemSchema).max(MAX_TASKS_CAP),
  })
  .strict();

export const taskListSchema = taskListObjectSchema.superRefine((value, ctx) => {
  const ids = new Set<string>();
  let activeCount = 0;
  for (const [index, item] of value.items.entries()) {
    if (ids.has(item.id)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Task ids must be unique.",
        path: ["items", index, "id"],
      });
    }
    ids.add(item.id);
    if (item.status === "active") {
      activeCount += 1;
    }
  }
  if (activeCount > 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "At most one task may be active.",
      path: ["items"],
    });
  }
});

export interface TaskList {
  schemaVersion: 1;
  source: TaskListSource;
  purpose?: TaskListPurpose;
  title?: string;
  items: TaskItem[];
}
