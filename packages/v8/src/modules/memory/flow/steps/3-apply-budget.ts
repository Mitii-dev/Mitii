import type { MemoryOmission } from "../../contracts";
import { DEFAULT_CHARACTERS_PER_TOKEN } from "../../defaults";
import type { ScoredMemory } from "../../helpers/rank/diversity";
import { applyLaneBudget } from "../../helpers/rank/laneBudget";
import { tagMemoryLane } from "../../helpers/inject/tagMemoryLane";
import type { MemoryLane } from "../../rules/lanes";

/**
 * Flow step 3: pack ranked facts into the token / max-fact budget.
 */
export function applyMemoryBudget(params: {
  scored: readonly ScoredMemory[];
  budgetTokens: number;
  maxFacts: number;
  query?: string;
  fileTargets?: readonly string[];
  route?: string;
}): {
  instructions: Array<{
    id: string;
    title?: string;
    content: string;
    priority: number;
    lane: MemoryLane;
    provenance: {
      memoryId: string;
      source: "memory";
      scopeKind: "user" | "workspace" | "project";
      score: number;
      privacy: "private" | "shareable";
      createdAt: string;
    };
  }>;
  omissions: MemoryOmission[];
  usedTokens: number;
  budgetOmitted: boolean;
  irrelevantOmissions: MemoryOmission[];
} {
  const instructions: Array<{
    id: string;
    title?: string;
    content: string;
    priority: number;
    lane: MemoryLane;
    provenance: {
      memoryId: string;
      source: "memory";
      scopeKind: "user" | "workspace" | "project";
      score: number;
      privacy: "private" | "shareable";
      createdAt: string;
    };
  }> = [];
  const omissions: MemoryOmission[] = [];
  let usedTokens = 0;
  let remaining = params.budgetTokens;
  let budgetOmitted = false;

  for (const entry of applyLaneBudget(
    params.scored,
    params.query ?? "",
    params.fileTargets ?? [],
    params.route,
  )) {
    if (instructions.length >= params.maxFacts) {
      omissions.push({
        memoryId: entry.fact.id,
        reason: "budget",
        tokens: estimateTokens(entry.fact.content),
      });
      budgetOmitted = true;
      continue;
    }

    const title = entry.fact.title ?? `Memory (${entry.fact.scope.kind})`;
    const lane = tagMemoryLane(entry.fact);
    const base =
      entry.fact.validation === "needs_revalidation"
        ? `[needs_revalidation] ${entry.fact.content.trim()}`
        : entry.fact.content.trim();
    const content =
      lane === "repository" && entry.fact.files.length > 0
        ? `${base} Files: ${entry.fact.files.slice(0, 6).join(", ")}. Live repository context stays current for these files.`
        : base;
    const tokens = estimateTokens(content);
    if (tokens > remaining) {
      omissions.push({
        memoryId: entry.fact.id,
        reason: "budget",
        tokens,
      });
      budgetOmitted = true;
      continue;
    }
    instructions.push({
      id: entry.fact.id,
      title,
      content,
      priority: Math.round(entry.score * 100),
      lane,
      provenance: {
        memoryId: entry.fact.id,
        source: "memory",
        scopeKind: entry.fact.scope.kind,
        score: clampProvenanceScore(entry.score),
        privacy: entry.fact.privacy,
        createdAt: entry.fact.createdAt,
      },
    });
    usedTokens += tokens;
    remaining -= tokens;
  }

  return {
    instructions,
    omissions,
    usedTokens,
    budgetOmitted,
    irrelevantOmissions: [],
  };
}

function clampProvenanceScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.min(1, Math.max(0, score));
}

export function estimateTokens(content: string): number {
  return Math.max(
    1,
    Math.ceil(content.length / DEFAULT_CHARACTERS_PER_TOKEN),
  );
}
