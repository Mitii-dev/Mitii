/**
 * Plan discovery dig policy: keep researching until ready, then stop.
 * LLM progress % is the semantic signal; hard ceilings + stagnation prevent
 * infinite loops. Numeric floors are a soft minimum / fallback only.
 *
 * Dig evidence is provenance-scoped: only dig-loop reads count (see
 * countDigLoopReads). Pre-dig peeks never satisfy floors or end idle deferral.
 */

export type DigTaskSize = "small" | "medium" | "large";

export type DiscoveryDigFloor = {
  /** Soft minimum dig-loop productive reads (guard + fallback). */
  minProductiveReads: number;
  /** Soft minimum searches. */
  minSearches: number;
  /**
   * Consecutive model turns with no new dig-loop read/search before we
   * consider stagnation. List/tree-only turns do not grow dig evidence —
   * see idleNeedReadsDeferral before stagnation stop.
   */
  maxIdleTurns: number;
  /**
   * Extra idle turns while dig-loop reads are below minProductiveReads or
   * LLM progress is incomplete — continue + nudge instead of stagnating.
   */
  idleNeedReadsDeferral: number;
  /** LLM progressPct at/above which readyToDraft may stop the dig. */
  readyProgressPct: number;
};

export type DiscoveryDigEvidence = {
  /** Dig-loop productive reads only (countDigLoopReads). */
  productiveReads: number;
  searches: number;
};

export type DiscoveryLlmProgress = {
  progressPct: number;
  readyToDraft: boolean;
};

export type DiscoveryDigDecision =
  | { action: "stop"; reasonCode: string }
  | { action: "continue"; reasonCode: string };

/** Consecutive fresh verdicts that each said ready with an identical gap set. */
export const DISCOVERY_STABLE_READY_TURNS = 3;

export type StableReadyTracker = { turns: number; gapKey?: string };

/**
 * Count a freshly scored verdict toward the stable-ready stop. A not-ready
 * verdict, or a ready verdict whose gaps changed, restarts the count.
 */
export function advanceStableReady(
  tracker: StableReadyTracker,
  verdict: { readyToDraft: boolean; gaps: readonly string[] },
): StableReadyTracker {
  if (!verdict.readyToDraft) return { turns: 0 };
  const gapKey = verdict.gaps
    .map((gap) => gap.trim().toLowerCase())
    .sort()
    .join("\n");
  if (tracker.turns > 0 && tracker.gapKey === gapKey) {
    return { turns: tracker.turns + 1, gapKey };
  }
  return { turns: 1, gapKey };
}

/** Floors scale with task size; ceilings stay in DiscoveryPassBudget. */
export function resolveDiscoveryDigFloor(
  taskSize?: DigTaskSize | string,
): DiscoveryDigFloor {
  if (taskSize === "large") {
    return {
      minProductiveReads: 4,
      minSearches: 2,
      maxIdleTurns: 3,
      idleNeedReadsDeferral: 4,
      readyProgressPct: 75,
    };
  }
  if (taskSize === "medium") {
    return {
      minProductiveReads: 3,
      minSearches: 1,
      maxIdleTurns: 3,
      idleNeedReadsDeferral: 3,
      readyProgressPct: 75,
    };
  }
  return {
    minProductiveReads: 2,
    minSearches: 1,
    maxIdleTurns: 2,
    idleNeedReadsDeferral: 2,
    readyProgressPct: 70,
  };
}

/** Soft numeric bar — used as fallback when LLM progress is unavailable. */
export function isDiscoveryDigFloorMet(
  evidence: DiscoveryDigEvidence,
  floor: DiscoveryDigFloor,
): boolean {
  return (
    evidence.productiveReads >= floor.minProductiveReads &&
    evidence.searches >= floor.minSearches
  );
}

/**
 * Absolute runaway ceilings for keepDigging (Plan live research).
 * Soft DiscoveryPassBudget numbers are guidance — dig completes on readiness,
 * not when the soft turn count elapses.
 */
export function resolveKeepDiggingSafetyLimits(budget: {
  maxModelTurns: number;
  maxFileReads: number;
  maxToolCalls: number;
  maxSearches: number;
}): {
  maxModelTurns: number;
  maxFileReads: number;
  maxToolCalls: number;
  maxSearches: number;
} {
  return {
    maxModelTurns: Math.min(64, Math.max(budget.maxModelTurns * 3, 36)),
    maxFileReads: Math.min(96, Math.max(budget.maxFileReads * 2, 48)),
    maxToolCalls: Math.min(144, Math.max(budget.maxToolCalls * 2, 72)),
    maxSearches: Math.min(96, Math.max(budget.maxSearches * 2, 48)),
  };
}

/**
 * Decide whether to keep digging or stop.
 *
 * keepDigging (Plan): stop on LLM ready + dig-loop floor, or idle stagnation.
 * Caps passed in are runaway safety only — not “draft because N turns elapsed”.
 * Without keepDigging: soft budget caps still bound the short agent pass.
 */
export function decideDiscoveryDigAction(params: {
  keepDigging: boolean;
  floorMet: boolean;
  evidence: DiscoveryDigEvidence;
  /** Model returned no tool calls this turn. */
  modelSaidStop: boolean;
  idleTurns: number;
  floor: DiscoveryDigFloor;
  turnsUsed: number;
  maxModelTurns: number;
  fileReads: number;
  maxFileReads: number;
  toolCalls: number;
  maxToolCalls: number;
  searches: number;
  maxSearches: number;
  /** Latest LLM progress assessment (optional). */
  llmProgress?: DiscoveryLlmProgress;
  /** Consecutive fresh ready verdicts with the same gaps (advanceStableReady). */
  stableReadyTurns?: number;
}): DiscoveryDigDecision {
  // Runaway safety only — caller passes soft budget or keepDigging safety limits.
  if (params.turnsUsed >= params.maxModelTurns) {
    return { action: "stop", reasonCode: "discovery_model_loop_turn_cap" };
  }
  if (params.fileReads >= params.maxFileReads) {
    return { action: "stop", reasonCode: "discovery_model_loop_read_cap" };
  }
  if (params.toolCalls >= params.maxToolCalls) {
    return { action: "stop", reasonCode: "discovery_model_loop_tool_cap" };
  }
  if (params.searches >= params.maxSearches) {
    return { action: "stop", reasonCode: "discovery_model_loop_search_cap" };
  }

  const llm = params.llmProgress;
  if (
    params.keepDigging &&
    llm &&
    llm.readyToDraft &&
    llm.progressPct >= params.floor.readyProgressPct &&
    params.evidence.productiveReads >= params.floor.minProductiveReads
  ) {
    return { action: "stop", reasonCode: "discovery_dig_llm_ready" };
  }

  // The scorer keeps saying ready with the same gaps but just under the bar:
  // more turns will not change the verdict.
  if (
    params.keepDigging &&
    llm?.readyToDraft === true &&
    (params.stableReadyTurns ?? 0) >= DISCOVERY_STABLE_READY_TURNS &&
    params.evidence.productiveReads >= params.floor.minProductiveReads
  ) {
    return { action: "stop", reasonCode: "discovery_dig_verdict_stable" };
  }

  if (!params.keepDigging) {
    if (params.floorMet) {
      return { action: "stop", reasonCode: "discovery_dig_floor_met" };
    }
    if (params.modelSaidStop) {
      return { action: "stop", reasonCode: "discovery_model_loop_natural_stop" };
    }
    return { action: "continue", reasonCode: "discovery_dig_continue" };
  }

  // List/tree-only turns do not grow dig-loop evidence — defer stagnation while
  // the dig floor is unmet or the assessor still says incomplete.
  if (params.idleTurns >= params.floor.maxIdleTurns) {
    const idleLimit =
      params.floor.maxIdleTurns + params.floor.idleNeedReadsDeferral;
    const digFloorUnmet =
      params.evidence.productiveReads < params.floor.minProductiveReads;
    const llmIncomplete =
      Boolean(llm) &&
      (!llm!.readyToDraft ||
        llm!.progressPct < params.floor.readyProgressPct);
    if ((digFloorUnmet || llmIncomplete) && params.idleTurns < idleLimit) {
      return {
        action: "continue",
        reasonCode: "discovery_dig_idle_need_reads",
      };
    }
    return { action: "stop", reasonCode: "discovery_dig_stagnation_stop" };
  }

  if (
    params.modelSaidStop &&
    params.evidence.productiveReads < params.floor.minProductiveReads
  ) {
    return { action: "continue", reasonCode: "discovery_dig_idle_need_reads" };
  }

  if (llm && !llm.readyToDraft) {
    if (params.modelSaidStop) {
      return { action: "continue", reasonCode: "discovery_dig_nudge_continue" };
    }
    return { action: "continue", reasonCode: "discovery_dig_llm_incomplete" };
  }

  // No usable LLM signal — fall back to numeric floor
  if (!llm && params.floorMet) {
    return { action: "stop", reasonCode: "discovery_dig_floor_met" };
  }

  if (params.modelSaidStop) {
    return { action: "continue", reasonCode: "discovery_dig_nudge_continue" };
  }

  return { action: "continue", reasonCode: "discovery_dig_continue" };
}

const DISCOVERY_STOP_CODES = new Set([
  "discovery_dig_llm_ready",
  "discovery_dig_verdict_stable",
  "discovery_dig_floor_met",
  "discovery_dig_stagnation_stop",
  "discovery_model_loop_natural_stop",
  "discovery_model_loop_model_error",
  "discovery_model_loop_skipped_no_llm",
]);

/** The stop code that ended a discovery pass: its last dig stop or cap code. */
export function resolveDiscoveryStop(pass: {
  reasonCodes: readonly string[];
  modelTurns?: number;
}): { reasonCode: string; modelTurns: number } | undefined {
  for (let index = pass.reasonCodes.length - 1; index >= 0; index -= 1) {
    const code = pass.reasonCodes[index]!;
    if (DISCOVERY_STOP_CODES.has(code) || /^discovery_model_loop_[a-z]+_cap$/.test(code)) {
      return { reasonCode: code.slice(0, 80), modelTurns: pass.modelTurns ?? 0 };
    }
  }
  return undefined;
}

export function renderDiscoveryDigNudge(
  floor: DiscoveryDigFloor,
  gaps?: readonly string[],
  opts?: { preferFileReads?: boolean },
): string {
  const gapLine =
    gaps && gaps.length > 0
      ? ` Focus next tools on: ${gaps.slice(0, 3).join("; ")}.`
      : "";
  const toolLine = opts?.preferFileReads
    ? "Prefer read_file on concrete unread files named in the gaps. Do not repeat directory_tree/list_directory on the same roots."
    : "Call readonly tools now — prefer read_file and search_files over repeated directory_tree.";
  return [
    "Dig-loop evidence is still thin for a concrete plan.",
    `Need dig-loop coverage (soft bar ≥${floor.minProductiveReads} productive reads / ≥${floor.minSearches} search) and LLM readiness ≥${floor.readyProgressPct}%.`,
    toolLine,
    "Do not stop or write a plan yet.",
    gapLine,
  ]
    .filter(Boolean)
    .join(" ");
}
