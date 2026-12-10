/**
 * Pre-plan discovery pass budgets: taskSize × window band.
 * Monotonic: compact ≤ standard ≤ wide for every cell (§6.5).
 */
import type { WindowBudgetBand } from "./bands";
import { resolveWindowBudgetBand } from "./bands";

export type DiscoveryTaskSize = "small" | "medium" | "large";

export type DiscoveryPassBudget = {
  /** Model/tool-loop turns during discovery. */
  maxModelTurns: number;
  /** Cap on file reads (seed pre-reads + model reads). */
  maxFileReads: number;
  /** Cap on search/glob tool uses. */
  maxSearches: number;
  /** Cap on total discovery tool calls. */
  maxToolCalls: number;
};

/** cells = turns / paths(=reads) — searches/toolCalls derived. */
const DISCOVERY_BUDGET_TABLE: Record<
  DiscoveryTaskSize,
  Record<
    WindowBudgetBand,
    Pick<DiscoveryPassBudget, "maxModelTurns" | "maxFileReads">
  >
> = {
  small: {
    compact: { maxModelTurns: 3, maxFileReads: 6 },
    standard: { maxModelTurns: 4, maxFileReads: 8 },
    wide: { maxModelTurns: 5, maxFileReads: 10 },
  },
  medium: {
    compact: { maxModelTurns: 5, maxFileReads: 10 },
    standard: { maxModelTurns: 6, maxFileReads: 12 },
    wide: { maxModelTurns: 8, maxFileReads: 16 },
  },
  large: {
    compact: { maxModelTurns: 9, maxFileReads: 20 },
    standard: { maxModelTurns: 12, maxFileReads: 28 },
    wide: { maxModelTurns: 16, maxFileReads: 36 },
  },
};

/** Legacy fixed fallback when size/band unknown. */
export const DEFAULT_DISCOVERY_PASS_BUDGET: DiscoveryPassBudget = {
  maxModelTurns: 3,
  maxFileReads: 8,
  maxSearches: 10,
  maxToolCalls: 14,
};

export function resolveDiscoveryPassBudget(
  taskSize?: DiscoveryTaskSize | string,
  windowBandOrTokens?: WindowBudgetBand | number,
): DiscoveryPassBudget {
  const size =
    taskSize === "medium" || taskSize === "large" ? taskSize : "small";
  const band =
    windowBandOrTokens === "compact" ||
    windowBandOrTokens === "standard" ||
    windowBandOrTokens === "wide"
      ? windowBandOrTokens
      : typeof windowBandOrTokens === "number"
        ? resolveWindowBudgetBand(windowBandOrTokens)
        : "standard";
  const cell = DISCOVERY_BUDGET_TABLE[size][band];
  const maxFileReads = cell.maxFileReads;
  const maxModelTurns = cell.maxModelTurns;
  const maxSearches = Math.min(48, Math.max(8, maxFileReads + 4));
  const maxToolCalls = Math.min(
    64,
    Math.max(12, maxFileReads + maxModelTurns + 6),
  );
  return {
    maxModelTurns,
    maxFileReads,
    maxSearches,
    maxToolCalls,
  };
}

/**
 * Shrink a discovery envelope after A/B/C scope lock so the phase stays
 * bounded (default ~65% of the unscoped pass).
 */
export function scaleDiscoveryPassBudget(
  budget: DiscoveryPassBudget,
  factor = 0.65,
): DiscoveryPassBudget {
  const clamped = Math.min(1, Math.max(0.25, factor));
  const scale = (n: number, floor: number) =>
    Math.max(floor, Math.ceil(n * clamped));
  return {
    maxModelTurns: scale(budget.maxModelTurns, 1),
    maxFileReads: scale(budget.maxFileReads, 2),
    maxSearches: scale(budget.maxSearches, 2),
    maxToolCalls: scale(budget.maxToolCalls, 4),
  };
}

/**
 * Amplify a discovery envelope (Plan mode = 2× agent 3A). Caps keep the
 * pass finite on wide/large cells.
 */
export function amplifyDiscoveryPassBudget(
  budget: DiscoveryPassBudget,
  factor = 2,
): DiscoveryPassBudget {
  const f = Math.min(4, Math.max(1, factor));
  return {
    maxModelTurns: Math.min(24, Math.ceil(budget.maxModelTurns * f)),
    maxFileReads: Math.min(72, Math.ceil(budget.maxFileReads * f)),
    maxSearches: Math.min(72, Math.ceil(budget.maxSearches * f)),
    maxToolCalls: Math.min(96, Math.ceil(budget.maxToolCalls * f)),
  };
}

/** Plan mode discovery: same table as agent 3A, then 2×. */
export function resolvePlanModeDiscoveryBudget(
  taskSize?: DiscoveryTaskSize | string,
  windowBandOrTokens?: WindowBudgetBand | number,
): DiscoveryPassBudget {
  return amplifyDiscoveryPassBudget(
    resolveDiscoveryPassBudget(taskSize, windowBandOrTokens),
    2,
  );
}

/** Assert monotonicity for tests / telemetry. */
export function assertDiscoveryBudgetsMonotonic(): void {
  const sizes: DiscoveryTaskSize[] = ["small", "medium", "large"];
  const bands: WindowBudgetBand[] = ["compact", "standard", "wide"];
  for (const size of sizes) {
    let prevTurns = 0;
    let prevReads = 0;
    for (const band of bands) {
      const b = resolveDiscoveryPassBudget(size, band);
      if (b.maxModelTurns < prevTurns || b.maxFileReads < prevReads) {
        throw new Error(
          `discovery budget non-monotonic: ${size}/${band}`,
        );
      }
      prevTurns = b.maxModelTurns;
      prevReads = b.maxFileReads;
    }
  }
}
