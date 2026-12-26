import type { StoreManager } from "../store";
import type { ClarificationPayload } from "./ClarificationTypes";
import { recordClarifySuspend } from "./ClarificationCap";

/** Stamp a normalized card onto the gate payload and persist resume session. */
export function persistClarificationGatePayload(params: {
  store: StoreManager;
  origin: string;
  payload: ClarificationPayload;
}): Record<string, unknown> {
  const { store, origin, payload } = params;
  if (payload.clarificationSession) {
    store.setSlice("clarificationSession", payload.clarificationSession);
  }
  recordClarifySuspend(store);
  return {
    clarifyOrigin: origin,
    clarificationPrompt: payload.clarificationPrompt,
    clarificationOptions: payload.clarificationOptions,
    ...(payload.clarificationContext
      ? { clarificationContext: payload.clarificationContext }
      : {}),
  };
}
