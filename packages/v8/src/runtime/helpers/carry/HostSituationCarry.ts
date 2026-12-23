/**
 * Workspace situation a run started with. A resume restarts the shell with
 * only a message, so finish checks must recover the original workspace root
 * and ask instead of treating a missing root as a pass.
 */

import type { RuntimeStartInput } from "../../contracts/input/RuntimeStartInput";

export const HOST_SITUATION_CARRY_SLICE = "hostSituationCarry" as const;
export const ORIGINAL_ASK_SLICE = "originalAsk" as const;

export interface HostSituationCarry {
  host?: RuntimeStartInput["host"];
}

type StoreLike = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

export function readHostSituationCarry(
  slices: Record<string, unknown> | undefined,
): HostSituationCarry {
  const raw = slices?.[HOST_SITUATION_CARRY_SLICE];
  if (!raw || typeof raw !== "object") return {};
  const host = (raw as HostSituationCarry).host;
  return host ? { host } : {};
}

/** Keep the first host snapshot; a thin resume must not erase cwd. */
export function recordHostSituationCarry(
  store: StoreLike,
  start: Partial<RuntimeStartInput>,
): HostSituationCarry {
  const prior = readHostSituationCarry({
    [HOST_SITUATION_CARRY_SLICE]: store.getSlice(HOST_SITUATION_CARRY_SLICE),
  });
  const next: HostSituationCarry = {
    host: start.host ?? prior.host,
  };
  if (next.host) store.setSlice(HOST_SITUATION_CARRY_SLICE, next);
  if (
    start.turnKind !== "continue" &&
    typeof start.message === "string" &&
    start.message.trim() &&
    !store.getSlice(ORIGINAL_ASK_SLICE)
  ) {
    store.setSlice(ORIGINAL_ASK_SLICE, start.message);
  }
  return next;
}

export function mergeHostSituationIntoResumeStart(params: {
  carry: HostSituationCarry;
  start: RuntimeStartInput;
}): RuntimeStartInput {
  if (params.start.host?.cwd || !params.carry.host) return params.start;
  return {
    ...params.start,
    host: {
      ...params.carry.host,
      ...params.start.host,
      cwd: params.start.host?.cwd ?? params.carry.host.cwd,
    },
  };
}

export function originalAskFromStore(
  store: StoreLike,
  fallback?: string,
): string | undefined {
  const stored = store.getSlice<string>(ORIGINAL_ASK_SLICE);
  return stored?.trim() || fallback;
}
