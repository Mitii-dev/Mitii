/**
 * Soft token budget for plans injected into execute prompts (agent/internal).
 * Plan mode durable MD does not use this as a length cap.
 */
export const DEFAULT_PLANNING_BUDGET_TOKENS = 1_200;

/** Characters-per-token estimate when no estimator is injected. */
export const DEFAULT_PLAN_CHARACTERS_PER_TOKEN = 4;

/** Maximum phases retained after compaction. Matches the artifact schema cap. */
export const DEFAULT_MAX_PLAN_PHASES = 12;

/** Maximum steps per phase retained after compaction / validation. */
export const DEFAULT_MAX_STEPS_PER_PHASE = 16;

/** Maximum open questions retained on a visible plan. */
export const DEFAULT_MAX_OPEN_QUESTIONS = 5;
