import { RUNTIME_DEFAULTS } from "../../defaults";
import type { StoreManager } from "../store";
import type { ClarificationPayload } from "./ClarificationTypes";

export const CLARIFY_SUSPEND_COUNT_SLICE = "clarifySuspendCount";

export function readClarifySuspendCount(store: StoreManager): number {
  const value = store.getSlice<number>(CLARIFY_SUSPEND_COUNT_SLICE);
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function clarifyCapReached(store: StoreManager): boolean {
  return readClarifySuspendCount(store) >= RUNTIME_DEFAULTS.maxClarifySuspends;
}

export function recordClarifySuspend(store: StoreManager): void {
  store.setSlice(
    CLARIFY_SUSPEND_COUNT_SLICE,
    readClarifySuspendCount(store) + 1,
  );
}

export function recommendedClarificationLabel(
  payload: ClarificationPayload,
): string {
  const recommended =
    payload.clarificationOptions.find((option) => option.recommended) ??
    payload.clarificationOptions[0];
  return recommended?.label ?? payload.clarificationPrompt;
}
