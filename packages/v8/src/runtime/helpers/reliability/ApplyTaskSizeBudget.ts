import { applyTaskSizeExecuteBudget } from "../../../modules/window-budget";
import type { TaskSizeState } from "./RunReliability";

export function applyTaskSizeBudgetToStore(store: {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
}): void {
  const size = store.getSlice<TaskSizeState>("taskSize")?.band;
  const windowBand = store.getSlice<{
    executeBudget?: {
      maxModelCalls: number;
      hardMaxModelCalls: number;
      maxToolCalls: number;
      hardMaxToolCalls: number;
    };
    reasonCodes?: string[];
  }>("windowBand");
  if (!windowBand?.executeBudget) return;
  store.setSlice("windowBand", {
    ...windowBand,
    executeBudget: applyTaskSizeExecuteBudget(windowBand.executeBudget, size),
    reasonCodes: [...(windowBand.reasonCodes ?? []), "window_task_size_overlay"],
  });
}
