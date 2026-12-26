/**
 * Provenance of discovery reads. A survey read (a root peek, a glob hit, a
 * sampled data file) shows what the repository looks like; it is not a place
 * the change lands. Only reads the model chose, or paths the ask named, may
 * become change surfaces.
 */

/** Reads that survey the workspace and never nominate an edit target. */
export const SURVEY_ONLY_READ_REASONS = [
  "discovery_root_peek",
  "discovery_root_glob",
  "discovery_sample_read",
] as const;

/** Peeks/globs that never opened the file body. Sample reads did. */
export const UNREAD_SURVEY_READ_REASONS = [
  "discovery_root_peek",
  "discovery_root_glob",
] as const;

/** Provenance text that marks a draft step as evidence, not work. */
const EVIDENCE_ONLY_STEP_MARKERS = [
  ...SURVEY_ONLY_READ_REASONS,
  "discovery_tool_read",
  "situation_pack_surroundings",
] as const;

/** Follow/peek reads nominate a change only when the ask named that path. */
const FOLLOW_OR_FOCUS_READ_REASONS = [
  "discovery_focus_peek",
  "discovery_import_follow",
] as const;

const CONSTRAINT_EXCLUSION =
  /\b(?:do not|don't|dont)\s+(?:rewrite|change|modify|touch|edit)\b/i;

const CONSTRAINT_TOKEN_STOP = new Set([
  "the",
  "and",
  "for",
  "from",
  "with",
  "that",
  "this",
  "framework",
  "object",
  "objects",
  "page",
]);

export function isSurveyOnlyReadReason(reason: string): boolean {
  const lower = reason.toLowerCase();
  return SURVEY_ONLY_READ_REASONS.some((marker) => lower.includes(marker));
}

export function isUnreadSurveyReadReason(reason: string): boolean {
  const lower = reason.toLowerCase();
  return UNREAD_SURVEY_READ_REASONS.some((marker) => lower.includes(marker));
}

export function mentionsEvidenceOnlyProvenance(text: string): boolean {
  const lower = text.toLowerCase();
  return EVIDENCE_ONLY_STEP_MARKERS.some((marker) => lower.includes(marker));
}

export function isFollowOrFocusReadReason(reason: string): boolean {
  const lower = reason.toLowerCase();
  return FOLLOW_OR_FOCUS_READ_REASONS.some((marker) => lower.includes(marker));
}

export function askNamesPath(query: string, path: string): boolean {
  const haystack = query.toLowerCase();
  const normalized = path.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
  if (!normalized) return false;
  if (haystack.includes(normalized)) return true;
  const base = normalized.split("/").pop() ?? normalized;
  if (base === "readme.md" && /\breadme\b/.test(haystack)) return true;
  return base.length > 3 && haystack.includes(base);
}

export function isUnnamedFollowOrFocusEvidence(
  text: string,
  paths: readonly string[],
  query: string,
): boolean {
  if (!isFollowOrFocusReadReason(text)) return false;
  return !paths.some((path) => askNamesPath(query, path));
}

export function constraintExcludesSurface(
  constraints: readonly string[],
  path: string,
  intent = "",
): boolean {
  const blob = `${path} ${intent}`.toLowerCase();
  for (const constraint of constraints) {
    const text = constraint.toLowerCase();
    if (!CONSTRAINT_EXCLUSION.test(text)) continue;
    if (
      /page[-\s]?objects?/.test(text) &&
      /(^|\/)(pages|components|selectors)\//.test(blob)
    ) {
      return true;
    }
    const named = text
      .replace(CONSTRAINT_EXCLUSION, " ")
      .split(/[^a-z0-9_./-]+/)
      .filter(
        (token) =>
          token.length > 3 &&
          !CONSTRAINT_TOKEN_STOP.has(token) &&
          (token.includes("/") || token.includes(".") || token.includes("-")),
      );
    if (named.some((token) => blob.includes(token))) {
      return true;
    }
  }
  return false;
}
