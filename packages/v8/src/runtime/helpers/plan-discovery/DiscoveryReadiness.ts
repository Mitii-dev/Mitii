/**
 * Map dig loop outcomes → plan-facing discovery readiness (W3c / §3.2).
 */

export const DISCOVERY_READY_STATUSES = [
  "ready",
  "capped_incomplete",
  "stagnated",
  "unknown",
] as const;

export type DiscoveryReadyStatus = (typeof DISCOVERY_READY_STATUSES)[number];

export type DiscoveryReadiness = {
  progressPct: number;
  status: DiscoveryReadyStatus;
  gaps: string[];
  readyToDraft: boolean;
};

export function resolveDiscoveryReadiness(params: {
  progressPct?: number;
  readyToDraft?: boolean;
  gaps?: readonly string[];
  reasonCodes: readonly string[];
}): DiscoveryReadiness {
  const progressPct = clampPct(params.progressPct ?? 0);
  const gaps = uniqueGaps(params.gaps ?? []);
  const readyToDraft = params.readyToDraft === true;

  let status: DiscoveryReadyStatus = "unknown";
  if (
    params.reasonCodes.includes("discovery_dig_stagnation_stop")
  ) {
    status = "stagnated";
  } else if (
    params.reasonCodes.some((code) =>
      /discovery_model_loop_(turn|read|tool|search)_cap$/.test(code),
    ) ||
    params.reasonCodes.includes("discovery_progress_assess_after_cap")
  ) {
    status = readyToDraft && progressPct >= 75 ? "ready" : "capped_incomplete";
  } else if (
    readyToDraft &&
    progressPct >= 75 &&
    (params.reasonCodes.includes("discovery_dig_llm_ready") ||
      params.reasonCodes.includes("discovery_dig_floor_met"))
  ) {
    status = "ready";
  } else if (readyToDraft && progressPct >= 75) {
    status = "ready";
  } else if (params.reasonCodes.includes("discovery_dig_until_floor")) {
    status = progressPct >= 75 && readyToDraft ? "ready" : "capped_incomplete";
  }

  return {
    progressPct,
    status,
    gaps: status === "ready" ? gaps : gaps.length > 0 ? gaps : defaultGaps(status),
    readyToDraft: status === "ready" || readyToDraft,
  };
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function uniqueGaps(gaps: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const gap of gaps) {
    const trimmed = gap.trim().slice(0, 200);
    if (!trimmed || seen.has(trimmed.toLowerCase())) continue;
    seen.add(trimmed.toLowerCase());
    out.push(trimmed);
    if (out.length >= 8) break;
  }
  return out;
}

function defaultGaps(status: DiscoveryReadyStatus): string[] {
  if (status === "stagnated") {
    return ["Discovery stopped after idle turns without new evidence."];
  }
  if (status === "capped_incomplete") {
    return ["Discovery hit a research budget cap before full coverage."];
  }
  return [];
}
