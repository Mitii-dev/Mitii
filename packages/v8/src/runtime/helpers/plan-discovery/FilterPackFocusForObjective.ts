/**
 * Plan-mode discovery: keep SituationPack focus only when it intersects the
 * current user ask. Stale HTTP-redesign focus must not dominate a notes plan.
 */

import { extractExplicitFilePaths } from "../../../modules/decision-policy";

export type FilterPackFocusForObjectiveResult = {
  focusPaths: string[];
  droppedStale: number;
  reasonCodes: string[];
};

function pathToken(path: string): string {
  return path.replace(/\\/g, "/").toLowerCase();
}

function objectiveMentionsPath(objective: string, path: string): boolean {
  const hay = objective.toLowerCase();
  const normalized = pathToken(path);
  if (hay.includes(normalized)) return true;
  const segments = normalized.split("/").filter(Boolean);
  for (const segment of segments) {
    if (segment.length < 3) continue;
    if (hay.includes(segment)) return true;
    const stem = segment.replace(/\.[a-z0-9]+$/i, "");
    if (stem.length >= 3 && hay.includes(stem)) return true;
  }
  return false;
}

/**
 * Retain pack focus paths that the current objective names (or that match
 * explicit file-like tokens in the message). Drop the rest as stale.
 */
export function filterPackFocusForObjective(input: {
  objective: string;
  focusPaths?: readonly string[];
}): FilterPackFocusForObjectiveResult {
  const focus = input.focusPaths ?? [];
  if (focus.length === 0) {
    return { focusPaths: [], droppedStale: 0, reasonCodes: [] };
  }

  const explicit = new Set(
    extractExplicitFilePaths(input.objective).map(pathToken),
  );
  const kept: string[] = [];
  for (const path of focus) {
    const key = pathToken(path);
    if (explicit.has(key) || objectiveMentionsPath(input.objective, path)) {
      kept.push(path);
    }
  }

  const droppedStale = focus.length - kept.length;
  const reasonCodes: string[] = [];
  if (droppedStale > 0) {
    reasonCodes.push("discovery_dropped_stale_pack_focus");
  }
  if (kept.length > 0) {
    reasonCodes.push("discovery_kept_relevant_pack_focus");
  }

  return { focusPaths: kept, droppedStale, reasonCodes };
}
