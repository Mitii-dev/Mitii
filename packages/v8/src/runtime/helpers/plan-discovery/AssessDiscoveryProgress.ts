/**
 * Lightweight LLM progress check for Plan discovery dig.
 * Returns a 0–100 % plus ready/gaps — not a substitute for hard budget caps.
 */

import {
  modelEventSchema,
  modelRequestSchema,
  type LlmPort,
} from "../../../modules/model-gateway";
import {
  countDigLoopReads,
  countProductiveDiscoveryReads,
} from "./PlanDiscoveryQuality";

export type DiscoveryProgressAssessment = {
  progressPct: number;
  readyToDraft: boolean;
  gaps: string[];
  reasonCodes: string[];
};

const SYSTEM = [
  "You assess whether Mitii Plan discovery has enough repository evidence to draft a concrete Change/Verify plan.",
  "Return ONLY raw JSON: {\"progressPct\":0-100,\"readyToDraft\":boolean,\"gaps\":[\"...\"]}.",
  "progressPct = how complete discovery is for the objective (not how much budget was used).",
  "readyToDraft=true when files already read cover the objective's change surfaces enough to plan (findings + phases), even if more polish is possible.",
  "Prefer ready only after excerpts show the commands, fields, or layout the plan must name. Continue truncated files before treating them as fully read.",
  "gaps = only still-unread paths that block drafting. Never list a path/prefix that already appears under Files read or Search hits.",
  "Do not invent gaps that restate the objective's research checklist after those surfaces were inspected.",
  "List at most 4 concrete gaps. No markdown. JSON object only.",
].join("\n");

/**
 * One short no-tools LLM call. Failures return a conservative assessment so
 * dig policy falls back to numeric floors / caps.
 */
export async function assessDiscoveryProgress(params: {
  llm: LlmPort;
  objective: string;
  filesRead: readonly {
    path: string;
    excerpt?: string;
    truncated?: boolean;
  }[];
  searchHits: readonly { path: string }[];
  notes?: readonly string[];
  /** When true, this is the post-cap final call — still return %. */
  afterHardCap?: boolean;
}): Promise<DiscoveryProgressAssessment> {
  const reasonCodes: string[] = ["discovery_progress_assess_started"];
  try {
    const request = modelRequestSchema.parse({
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: [
            params.afterHardCap
              ? "Hard research budget was hit. Score readiness honestly and list remaining gaps."
              : "Score current discovery readiness for drafting.",
            `Objective:\n${params.objective.slice(0, 1_000)}`,
            `Files read (${params.filesRead.length}):\n${
              params.filesRead
                .slice(0, 40)
                .map((file) => {
                  const excerpt = file.excerpt?.trim()
                    ? `\n${file.excerpt.trim().slice(0, 400)}`
                    : "";
                  const truncated = file.truncated ? " (truncated)" : "";
                  return `${file.path}${truncated}${excerpt}`;
                })
                .join("\n") || "(none)"
            }`,
            `Search hits (${params.searchHits.length}):\n${
              params.searchHits
                .slice(0, 40)
                .map((hit) => hit.path)
                .join("\n") || "(none)"
            }`,
            params.notes && params.notes.length > 0
              ? `Notes:\n${params.notes.slice(0, 6).join("\n")}`
              : "",
          ]
            .filter(Boolean)
            .join("\n\n"),
        },
      ],
      temperature: 0,
      // Reasoning models may burn tokens on chain-of-thought; keep headroom for JSON.
      maximumOutputTokens: 2_000,
      stream: false,
      toolChoice: "none",
      reasoning: {
        enabled: false,
        effort: "low",
        includeInResponse: false,
      },
    });

    const text = await collectText(params.llm, request);
    const parsed = coerceAssessment(parseLastJsonObject(text));
    if (!parsed) {
      reasonCodes.push(
        text.trim().length === 0
          ? "discovery_progress_assess_empty"
          : "discovery_progress_assess_parse_failed",
      );
      return heuristicAssessment(params, reasonCodes);
    }
    reasonCodes.push("discovery_progress_assess_ok");
    if (params.afterHardCap) {
      reasonCodes.push("discovery_progress_assess_after_cap");
    }
    return {
      ...refineAssessmentAgainstEvidence(parsed, params),
      reasonCodes,
    };
  } catch {
    reasonCodes.push("discovery_progress_assess_failed");
    return heuristicAssessment(params, reasonCodes);
  }
}

async function collectText(
  llm: LlmPort,
  request: ReturnType<typeof modelRequestSchema.parse>,
): Promise<string> {
  let content = "";
  for await (const raw of llm.complete(request)) {
    const event = modelEventSchema.parse(raw);
    if (event.type === "content_delta") content += event.content;
    if (event.type === "failed" || event.type === "cancelled") {
      throw new Error(event.error.message);
    }
  }
  return content.trim();
}

function coerceAssessment(
  raw: unknown,
): Omit<DiscoveryProgressAssessment, "reasonCodes"> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const pctRaw = record.progressPct ?? record.progress ?? record.percent;
  const pct =
    typeof pctRaw === "number"
      ? pctRaw
      : typeof pctRaw === "string"
        ? Number(pctRaw)
        : NaN;
  if (!Number.isFinite(pct)) return undefined;
  const progressPct = Math.max(0, Math.min(100, Math.round(pct)));
  const readyToDraft =
    record.readyToDraft === true ||
    record.ready === true ||
    record.complete === true;
  const gaps: string[] = [];
  if (Array.isArray(record.gaps)) {
    for (const gap of record.gaps) {
      if (typeof gap === "string" && gap.trim()) {
        gaps.push(gap.trim().slice(0, 200));
      }
      if (gaps.length >= 4) break;
    }
  }
  return { progressPct, readyToDraft, gaps };
}

/**
 * Drop assessor gaps already covered by dig evidence. When leftover gaps are
 * empty and dig coverage is solid, allow readyToDraft even if the model was
 * overly cautious (mitii-bench false "cases/ unread" after reading cases/).
 */
export function refineAssessmentAgainstEvidence(
  assessment: Omit<DiscoveryProgressAssessment, "reasonCodes">,
  evidence: {
    filesRead: readonly { path: string }[];
    searchHits: readonly { path: string }[];
  },
): Omit<DiscoveryProgressAssessment, "reasonCodes"> {
  const observed = collectObservedPrefixes(evidence);
  const gaps = assessment.gaps.filter(
    (gap) => !gapCoveredByEvidence(gap, observed),
  );
  const digLoop = countDigLoopReads(evidence.filesRead);
  const productive =
    digLoop > 0
      ? digLoop
      : countProductiveDiscoveryReads(evidence.filesRead);
  let readyToDraft = assessment.readyToDraft;
  let progressPct = assessment.progressPct;
  if (!readyToDraft && gaps.length === 0 && productive >= 3) {
    readyToDraft = true;
    progressPct = Math.max(progressPct, 78);
  } else if (
    !readyToDraft &&
    gaps.length <= 1 &&
    productive >= 6 &&
    evidence.searchHits.length >= 1 &&
    progressPct >= 55
  ) {
    // Broad coverage with only a polish leftover — draft, don't clarify.
    readyToDraft = true;
    progressPct = Math.max(progressPct, 75);
  }
  return { progressPct, readyToDraft, gaps: gaps.slice(0, 4) };
}

function collectObservedPrefixes(evidence: {
  filesRead: readonly { path: string }[];
  searchHits: readonly { path: string }[];
}): string[] {
  const out: string[] = [];
  for (const file of evidence.filesRead) {
    const path = normalizePath(file.path);
    if (path) out.push(path);
  }
  for (const hit of evidence.searchHits) {
    const path = normalizePath(hit.path);
    if (path) out.push(path);
  }
  return out;
}

function gapCoveredByEvidence(gap: string, observed: readonly string[]): boolean {
  const normalizedGap = normalizePath(gap);
  // Bare roots like "cases/" or "scripts" — covered if dig read anything under them.
  if (
    /^(cases|catalog|scripts|packages|starters|docs|src|apps)$/.test(
      normalizedGap,
    )
  ) {
    return observed.some(
      (path) => path === normalizedGap || path.startsWith(`${normalizedGap}/`),
    );
  }
  const tokens = extractPathTokens(gap);
  if (tokens.length === 0) return false;
  return tokens.some((token) =>
    observed.some(
      (path) =>
        path === token ||
        path.startsWith(`${token}/`) ||
        path.startsWith(token),
    ),
  );
}

function extractPathTokens(gap: string): string[] {
  const tokens: string[] = [];
  const re =
    /\b(?:packages\/[a-z0-9._-]+(?:\/[a-z0-9._*-]+)*|cases|catalog|scripts|starters|docs|src|apps)(?:\/[a-z0-9._*-]+)*/gi;
  for (const match of gap.matchAll(re)) {
    const token = normalizePath(match[0] ?? "");
    if (token) tokens.push(token);
  }
  // Whole-gap path when the assessor returns only "cases/" or "packages/runner".
  const whole = normalizePath(gap);
  if (
    whole &&
    /^(cases|catalog|scripts|starters|docs|src|apps|packages)(\/|$)/.test(whole)
  ) {
    tokens.push(whole);
  }
  return tokens;
}

function normalizePath(value: string): string {
  return value
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/** Fallback when the assessor returns empty/unparseable JSON (common on reasoning models). */
function heuristicAssessment(
  params: {
    filesRead: readonly { path: string; reason?: string }[];
    searchHits: readonly { path: string }[];
    afterHardCap?: boolean;
  },
  reasonCodes: string[],
): DiscoveryProgressAssessment {
  reasonCodes.push("discovery_progress_assess_heuristic");
  const digLoop = countDigLoopReads(params.filesRead);
  // When callers omit provenance (unit stubs), fall back to all productive paths.
  const productive =
    digLoop > 0
      ? digLoop
      : countProductiveDiscoveryReads(params.filesRead);
  const searches = params.searchHits.length;
  const progressPct = Math.max(
    0,
    Math.min(90, productive * 12 + searches * 8),
  );
  // Never claim ready without a parsed LLM assessor — count-only "ready"
  // stopped dig early and drafted hollow plans (mitii-bench soak).
  const readyToDraft = false;
  const gaps: string[] = [];
  if (productive < 2) {
    gaps.push("Too few dig-loop productive file reads for a concrete plan.");
  }
  if (searches < 1 && productive < 4) {
    gaps.push("No search/glob coverage yet for related tests or configs.");
  }
  if (params.afterHardCap) {
    gaps.push("Hard research budget ended before full coverage.");
  }
  if (gaps.length === 0) {
    gaps.push("Could not score discovery progress; keep researching.");
  }
  return {
    progressPct,
    readyToDraft,
    gaps: gaps.slice(0, 4),
    reasonCodes,
  };
}

function parseLastJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try {
    return JSON.parse(text.slice(start, end + 1)) as unknown;
  } catch {
    return undefined;
  }
}

/** Host-facing one-liner for thinking / model_delta previews. */
export function formatDiscoveryProgressPreview(
  assessment: Pick<
    DiscoveryProgressAssessment,
    "progressPct" | "readyToDraft" | "gaps"
  >,
): string {
  const gaps =
    assessment.gaps.length > 0
      ? ` Gaps: ${assessment.gaps.slice(0, 2).join("; ")}`
      : "";
  return `Discovery — ${
    assessment.readyToDraft ? "ready to draft" : "still reading"
  }.${gaps}`.slice(0, 200);
}
