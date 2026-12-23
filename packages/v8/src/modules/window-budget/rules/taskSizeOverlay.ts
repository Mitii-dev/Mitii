export type TaskSizeBudgetBand = "small" | "medium" | "large";

export interface ExecuteCallBudget {
  maxModelCalls: number;
  hardMaxModelCalls: number;
  maxToolCalls: number;
  hardMaxToolCalls: number;
}

const SIZE_SCALE: Record<TaskSizeBudgetBand, number> = {
  small: 0.75,
  medium: 1,
  large: 1.5,
};

/** Large execute gets more room than small. Caps stay at least 8 / 16. */
export function applyTaskSizeExecuteBudget<T extends ExecuteCallBudget>(
  budget: T,
  size?: string,
): T {
  const band: TaskSizeBudgetBand =
    size === "small" || size === "large" ? size : "medium";
  const scale = SIZE_SCALE[band];
  const maxModelCalls = Math.max(8, Math.round(budget.maxModelCalls * scale));
  const hardMaxModelCalls = Math.max(
    maxModelCalls,
    Math.round(budget.hardMaxModelCalls * scale),
  );
  const maxToolCalls = Math.max(16, Math.round(budget.maxToolCalls * scale));
  const hardMaxToolCalls = Math.max(
    maxToolCalls,
    Math.round(budget.hardMaxToolCalls * scale),
  );
  return {
    ...budget,
    maxModelCalls,
    hardMaxModelCalls,
    maxToolCalls,
    hardMaxToolCalls,
  };
}
