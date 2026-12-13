import { tagMemoryLane } from "../inject/tagMemoryLane";
import type { ScoredMemory } from "./diversity";
import { routeMemoryIntent } from "./intentRoute";

const LANE_CAP: Record<string, number> = {
  procedural: 4,
  semantic: 4,
  episodic: 2,
  entity: 2,
  repository: 2,
  working: 2,
};

/** Keep a split budget per lane so residue cannot fill the whole bag. */
export function applyLaneBudget(
  scored: readonly ScoredMemory[],
  query = "",
  fileTargets: readonly string[] = [],
  route?: string,
): ScoredMemory[] {
  if (route === "index") {
    return scored.filter(
      (row) =>
        row.fact.pinned === true &&
        (row.fact.claimKey?.startsWith("loc:") || row.fact.type === "preference"),
    );
  }
  const preferred = new Set(routeMemoryIntent(query));
  if (route === "plan") {
    preferred.add("procedural");
    preferred.add("semantic");
  }
  if (route === "execute") {
    preferred.add("entity");
    preferred.add("repository");
    preferred.add("semantic");
    if (/\b(continue|continuing|previous|last time)\b/i.test(query)) {
      preferred.add("episodic");
    }
  }
  const allowEpisodes = preferred.has("episodic");
  const focus = new Set(fileTargets);
  const counts = new Map<string, number>();
  const kept: ScoredMemory[] = [];
  const ordered = [...scored].sort((left, right) => {
    const leftLane = tagMemoryLane(left.fact);
    const rightLane = tagMemoryLane(right.fact);
    const leftPref = preferred.has(leftLane) ? 1 : 0;
    const rightPref = preferred.has(rightLane) ? 1 : 0;
    if (left.fact.pinned && !right.fact.pinned) return -1;
    if (right.fact.pinned && !left.fact.pinned) return 1;
    if (route === "plan") {
      const leftPlan =
        left.fact.type === "architecture" || left.fact.type === "workflow" ? 1 : 0;
      const rightPlan =
        right.fact.type === "architecture" || right.fact.type === "workflow"
          ? 1
          : 0;
      if (rightPlan !== leftPlan) return rightPlan - leftPlan;
    }
    const leftWorkflow = left.fact.type === "workflow" ? 1 : 0;
    const rightWorkflow = right.fact.type === "workflow" ? 1 : 0;
    if (rightWorkflow !== leftWorkflow) return rightWorkflow - leftWorkflow;
    if (rightPref !== leftPref) return rightPref - leftPref;
    return right.score - left.score;
  });
  for (const row of ordered) {
    const lane = tagMemoryLane(row.fact);
    if (
      route === "plan" &&
      (row.fact.tags.includes("plan_evidence") ||
        /\bdeclares script\b/i.test(row.fact.content))
    ) {
      continue;
    }
    const relatedEpisode =
      lane === "episodic" &&
      row.fact.files.some((file) => focus.has(file)) &&
      (route === "execute" || allowEpisodes);
    if (
      lane === "episodic" &&
      !allowEpisodes &&
      !relatedEpisode &&
      row.fact.pinned !== true &&
      !row.fact.files.some((file) => focus.has(file))
    ) {
      continue;
    }
    const used = counts.get(lane) ?? 0;
    const cap = LANE_CAP[lane] ?? 3;
    if (used >= cap && row.fact.pinned !== true) continue;
    counts.set(lane, used + 1);
    kept.push(row);
  }
  return kept;
}
