import { PLAN_STEP_PATH_LIMITS } from "../planning";

/** Maximum live tasks shown and stored. Plans may have more steps. */
export const DEFAULT_MAX_TASKS = 8;

/** Schema/runtime ceiling for window-scaled live lists on large contexts. */
export const MAX_TASKS_CAP = 12;

/** Minimum tasks required for a replace/derive result. */
export const DEFAULT_MIN_TASKS = 1;

export const DEFAULT_MAX_TASK_TITLE_CHARS = 200;

export const DEFAULT_MAX_TASK_DETAIL_CHARS = 4_000;

export const DEFAULT_MAX_TASK_ACTION_CHARS = 4_000;

export const DEFAULT_MAX_TASK_DONE_WHEN_CHARS = 2_000;

export const DEFAULT_MAX_TASK_VERIFY_CHARS = 1_000;

export const DEFAULT_MAX_TASK_ID_CHARS = 64;

/** Max mustRead / affected / likelyModify paths kept on a live task row. */
export const DEFAULT_MAX_TASK_PATHS = 8;

/** Max write targets on a live task row; matches what one plan step may write. */
export const DEFAULT_MAX_TASK_WRITE_PATHS = PLAN_STEP_PATH_LIMITS.write;

export const DEFAULT_MAX_TASK_PATH_CHARS = 500;
