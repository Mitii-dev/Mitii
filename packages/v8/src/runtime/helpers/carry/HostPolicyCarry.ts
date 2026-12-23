/**
 * Host policy a run was started with. A resume restarts the shell with only a
 * message, so without this carry the resumed run silently falls back to
 * defaults (approval mode, exploration depth, window, pins, rule ids).
 *
 * Only policy fields are carried — never per-turn material (message, history,
 * situation snapshots), which a resume must not replay.
 */

import type { RuntimeStartInput } from "../../contracts/input/RuntimeStartInput";

export const HOST_POLICY_CARRY_SLICE = "hostPolicyCarry" as const;

/** Start-input fields that express host policy rather than the current turn. */
export const HOST_POLICY_FIELDS = [
  "approvalMode",
  "explorationDepth",
  "contextWindowTokens",
  "mcpServerIds",
  "requiredSkillIds",
  "requiredMcpServerIds",
  "pinnedPaths",
  "projectRuleIds",
  "projectRuleAttachments",
  "userSafetyRuleIds",
  "userSafetyRuleAttachments",
  "mcpAttachments",
  "protectedPaths",
  "forcePlanningDepth",
] as const satisfies readonly (keyof RuntimeStartInput)[];

export type HostPolicyField = (typeof HOST_POLICY_FIELDS)[number];
export type HostPolicyCarry = Partial<Pick<RuntimeStartInput, HostPolicyField>>;

type StoreLike = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

/** Pick the defined host-policy fields from a start input. */
export function pickHostPolicy(
  start: Partial<RuntimeStartInput>,
): HostPolicyCarry {
  const picked: Record<string, unknown> = {};
  for (const field of HOST_POLICY_FIELDS) {
    const value = start[field];
    if (value !== undefined) picked[field] = value;
  }
  return picked as HostPolicyCarry;
}

/** Read a carry previously recorded in a store slice map. */
export function readHostPolicyCarry(
  slices: Record<string, unknown> | undefined,
): HostPolicyCarry {
  const raw = slices?.[HOST_POLICY_CARRY_SLICE];
  if (!raw || typeof raw !== "object") return {};
  return pickHostPolicy(raw as Partial<RuntimeStartInput>);
}

/**
 * Record the effective host policy for this run. Fields the incoming start
 * omits keep their previously carried value, so a thin resume never erases
 * what the original start set.
 */
export function recordHostPolicyCarry(
  store: StoreLike,
  start: Partial<RuntimeStartInput>,
): HostPolicyCarry {
  const prior = readHostPolicyCarry({
    [HOST_POLICY_CARRY_SLICE]: store.getSlice(HOST_POLICY_CARRY_SLICE),
  });
  const next = { ...prior, ...pickHostPolicy(start) };
  store.setSlice(HOST_POLICY_CARRY_SLICE, next);
  return next;
}

/**
 * Start input for a resumed run: carried policy underneath, explicit resume
 * overrides on top, then the per-turn fields.
 */
export function mergeHostPolicyIntoResumeStart(params: {
  carry: HostPolicyCarry;
  overrides?: HostPolicyCarry;
  turn: Pick<RuntimeStartInput, "runId" | "message"> &
    Partial<Pick<RuntimeStartInput, "turnKind">>;
}): RuntimeStartInput {
  return {
    ...params.carry,
    ...pickHostPolicy(params.overrides ?? {}),
    ...params.turn,
  } as RuntimeStartInput;
}
