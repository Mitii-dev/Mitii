import { z } from "zod";

import {
  DEFAULT_MAX_TASK_ACTION_CHARS,
  DEFAULT_MAX_TASK_DONE_WHEN_CHARS,
  DEFAULT_MAX_TASK_ID_CHARS,
  DEFAULT_MAX_TASK_PATHS,
  DEFAULT_MAX_TASK_TITLE_CHARS,
  DEFAULT_MAX_TASK_VERIFY_CHARS,
  DEFAULT_MAX_TASK_WRITE_PATHS,
} from "../../defaults";

export const taskBriefSchema = z
  .object({
    id: z.string().min(1).max(DEFAULT_MAX_TASK_ID_CHARS),
    title: z.string().min(1).max(DEFAULT_MAX_TASK_TITLE_CHARS),
    phaseId: z.string().min(1).max(DEFAULT_MAX_TASK_ID_CHARS).optional(),
    actionSummary: z.string().min(1).max(DEFAULT_MAX_TASK_ACTION_CHARS).optional(),
    doneWhen: z.string().min(1).max(DEFAULT_MAX_TASK_DONE_WHEN_CHARS).optional(),
    verify: z.string().min(1).max(DEFAULT_MAX_TASK_VERIFY_CHARS).optional(),
    write: z.array(z.string().min(1)).max(DEFAULT_MAX_TASK_WRITE_PATHS).optional(),
    mustRead: z.array(z.string().min(1)).max(DEFAULT_MAX_TASK_PATHS).optional(),
    affected: z.array(z.string().min(1)).max(DEFAULT_MAX_TASK_PATHS).optional(),
    likelyModify: z.array(z.string().min(1)).max(DEFAULT_MAX_TASK_PATHS).optional(),
  })
  .strict();

export type TaskBrief = z.infer<typeof taskBriefSchema>;
