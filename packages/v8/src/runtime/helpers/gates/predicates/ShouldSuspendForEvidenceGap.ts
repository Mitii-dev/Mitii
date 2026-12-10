/**
 * D17 follow-on — soft dig cannot proceed → short clarify (evidence_gap).
 * Hard scope_fork still wins; ready dig / concrete drafted plans do not suspend.
 *
 * Assessor "gaps" that are dig research TODOs (unread paths / layout inventory)
 * are never asked of the user — dig owns those, not the chat harness.
 */

import {
  filterUserFacingEvidenceGaps,
  isDigResearchTodoGap,
} from "../../../../modules/planning/helpers/digResearchGaps";

export type EvidenceGapReadiness = {
  status?: string;
  progressPct?: number;
  gaps?: readonly string[];
  readyToDraft?: boolean;
};

export { filterUserFacingEvidenceGaps, isDigResearchTodoGap };

/**
 * True when plan-mode dig capped/stagnated with *user-facing* blocking gaps
 * and there is no concrete drafted plan yet.
 */
export function shouldSuspendForEvidenceGap(params: {
  modePlan: boolean;
  /** Hard multi-outcome fork already owns clarify. */
  scopeFork?: boolean;
  readiness?: EvidenceGapReadiness | null;
  /**
   * Concrete non-hollow plan already drafted — keep dig gaps on the MD for
   * Build; do not bounce the user into "read cases/" clarify.
   */
  hasReadyPlan?: boolean;
}): boolean {
  if (!params.modePlan || params.scopeFork) return false;
  if (params.hasReadyPlan === true) return false;
  const readiness = params.readiness;
  if (!readiness) return false;
  const status = readiness.status ?? "unknown";
  if (status !== "capped_incomplete" && status !== "stagnated") {
    return false;
  }
  const pct =
    typeof readiness.progressPct === "number" &&
    Number.isFinite(readiness.progressPct)
      ? readiness.progressPct
      : 0;
  if (pct >= 75 && readiness.readyToDraft === true) {
    return false;
  }
  const gaps = filterUserFacingEvidenceGaps(readiness.gaps ?? []);
  return gaps.length > 0;
}

/** Host-facing prompt from readiness gaps (no A/B/C harness). */
export function buildEvidenceGapClarificationPrompt(
  readiness?: EvidenceGapReadiness | null,
): string {
  const gaps = filterUserFacingEvidenceGaps(readiness?.gaps ?? []).slice(0, 5);
  const lead =
    "Discovery could not finish — answer briefly so planning can continue:";
  if (gaps.length === 0) {
    return `${lead} What concrete files or outcomes should this plan cover?`;
  }
  return `${lead}\n${gaps.map((gap, i) => `${i + 1}. ${gap}`).join("\n")}`;
}
