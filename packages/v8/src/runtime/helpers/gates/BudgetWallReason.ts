import { CONTINUE_REASONS } from "./constants";
import { LEGACY_CONTINUE_REASON_MAP } from "./MapLegacyContinueReason";

/** Checkpoint continue-wall reason, including legacy strings still stored on older checkpoints. */
export const BUDGET_WALL_REASONS = [
  ...CONTINUE_REASONS,
  ...(Object.keys(LEGACY_CONTINUE_REASON_MAP) as Array<
    keyof typeof LEGACY_CONTINUE_REASON_MAP
  >),
] as const;

export type BudgetWallReason = (typeof BUDGET_WALL_REASONS)[number];
