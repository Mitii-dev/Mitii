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

/** Provenance text that marks a draft step as evidence, not work. */
const EVIDENCE_ONLY_STEP_MARKERS = [
  ...SURVEY_ONLY_READ_REASONS,
  "discovery_tool_read",
  "situation_pack_surroundings",
] as const;

export function isSurveyOnlyReadReason(reason: string): boolean {
  const lower = reason.toLowerCase();
  return SURVEY_ONLY_READ_REASONS.some((marker) => lower.includes(marker));
}

export function mentionsEvidenceOnlyProvenance(text: string): boolean {
  const lower = text.toLowerCase();
  return EVIDENCE_ONLY_STEP_MARKERS.some((marker) => lower.includes(marker));
}
