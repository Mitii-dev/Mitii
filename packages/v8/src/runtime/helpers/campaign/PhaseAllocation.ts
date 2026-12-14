/**
 * Per-phase execute allocation X: model calls, tool calls, loop iterations, wall time.
 * Each phase starts with a fresh X. Exhaustion pauses the unfinished phase.
 */

export interface PhaseAllocationLimits {
  maxModelCalls: number;
  maxToolCalls: number;
  maxLoopIterations: number;
  maxWallTimeMs: number;
}

export interface PhaseAllocationState {
  phaseId: string;
  startedAtMs: number;
  modelCalls: number;
  toolCalls: number;
  loopIterations: number;
  limits: PhaseAllocationLimits;
  status: "running" | "paused" | "blocked";
}

export const DEFAULT_PHASE_ALLOCATION: PhaseAllocationLimits = {
  maxModelCalls: 48,
  maxToolCalls: 96,
  maxLoopIterations: 48,
  maxWallTimeMs: 20 * 60 * 1000,
};

/**
 * Plan campaigns keep the raised phase allocation even when the window
 * execute share is smaller, and still accept a larger budget.
 */
export function planCampaignAllocationLimits(
  input: Parameters<typeof phaseAllocationLimitsFromExecuteBudget>[0],
): PhaseAllocationLimits {
  const fromBudget = phaseAllocationLimitsFromExecuteBudget(input);
  return {
    ...DEFAULT_PHASE_ALLOCATION,
    ...fromBudget,
    maxModelCalls: Math.max(
      DEFAULT_PHASE_ALLOCATION.maxModelCalls,
      fromBudget.maxModelCalls ?? 0,
    ),
    maxLoopIterations: Math.max(
      DEFAULT_PHASE_ALLOCATION.maxLoopIterations,
      fromBudget.maxLoopIterations ?? 0,
    ),
    maxToolCalls: Math.max(
      DEFAULT_PHASE_ALLOCATION.maxToolCalls,
      fromBudget.maxToolCalls ?? 0,
    ),
    maxWallTimeMs: Math.max(
      DEFAULT_PHASE_ALLOCATION.maxWallTimeMs,
      fromBudget.maxWallTimeMs ?? 0,
    ),
  };
}

/** Current execute budget applied as one phase allocation X. */
export function phaseAllocationLimitsFromExecuteBudget(input: {
  executeBudget?: { maxModelCalls?: number; maxToolCalls?: number };
  run?: { maxModelCalls?: number; maxToolCalls?: number };
  grant?: { maxToolCalls?: number; maxWallTimeMs?: number };
}): Partial<PhaseAllocationLimits> {
  const maxModelCalls =
    input.executeBudget?.maxModelCalls ?? input.run?.maxModelCalls;
  const maxToolCalls =
    input.grant?.maxToolCalls ??
    input.executeBudget?.maxToolCalls ??
    input.run?.maxToolCalls;
  return {
    ...(typeof maxModelCalls === "number" && maxModelCalls > 0
      ? { maxModelCalls, maxLoopIterations: maxModelCalls }
      : {}),
    ...(typeof maxToolCalls === "number" && maxToolCalls > 0
      ? { maxToolCalls }
      : {}),
    ...(typeof input.grant?.maxWallTimeMs === "number" &&
    input.grant.maxWallTimeMs > 0
      ? { maxWallTimeMs: input.grant.maxWallTimeMs }
      : {}),
  };
}

export function startPhaseAllocation(input: {
  phaseId: string;
  limits?: Partial<PhaseAllocationLimits>;
  nowMs?: number;
}): PhaseAllocationState {
  return {
    phaseId: input.phaseId,
    startedAtMs: input.nowMs ?? Date.now(),
    modelCalls: 0,
    toolCalls: 0,
    loopIterations: 0,
    limits: { ...DEFAULT_PHASE_ALLOCATION, ...input.limits },
    status: "running",
  };
}

export function recordPhaseAllocation(
  state: PhaseAllocationState,
  delta: {
    modelCalls?: number;
    toolCalls?: number;
    loopIterations?: number;
  },
): PhaseAllocationState {
  return {
    ...state,
    modelCalls: state.modelCalls + Math.max(0, delta.modelCalls ?? 0),
    toolCalls: state.toolCalls + Math.max(0, delta.toolCalls ?? 0),
    loopIterations: state.loopIterations + Math.max(0, delta.loopIterations ?? 0),
  };
}

export function phaseAllocationExhausted(
  state: PhaseAllocationState,
  nowMs: number = Date.now(),
): false | "model_calls" | "tool_calls" | "loop_iterations" | "wall_time" {
  if (state.modelCalls >= state.limits.maxModelCalls) return "model_calls";
  if (state.toolCalls >= state.limits.maxToolCalls) return "tool_calls";
  if (state.loopIterations >= state.limits.maxLoopIterations) return "loop_iterations";
  if (nowMs - state.startedAtMs >= state.limits.maxWallTimeMs) return "wall_time";
  return false;
}

export function pausePhaseAllocation(
  state: PhaseAllocationState,
  status: "paused" | "blocked" = "paused",
): PhaseAllocationState {
  return { ...state, status };
}

/** Continue resumes the same unfinished phase with a fresh X. */
export function resumePhaseAllocation(
  state: PhaseAllocationState,
  nowMs: number = Date.now(),
): PhaseAllocationState {
  return startPhaseAllocation({
    phaseId: state.phaseId,
    limits: state.limits,
    nowMs,
  });
}

export function ensurePhaseAllocation(input: {
  current?: PhaseAllocationState;
  phaseId: string;
  limits?: Partial<PhaseAllocationLimits>;
  resumePaused?: boolean;
  nowMs?: number;
}): PhaseAllocationState {
  if (!input.current || input.current.phaseId !== input.phaseId) {
    return startPhaseAllocation({
      phaseId: input.phaseId,
      limits: input.limits ?? input.current?.limits,
      nowMs: input.nowMs,
    });
  }
  if (input.resumePaused && input.current.status === "paused") {
    return resumePhaseAllocation(input.current, input.nowMs);
  }
  return input.current;
}
