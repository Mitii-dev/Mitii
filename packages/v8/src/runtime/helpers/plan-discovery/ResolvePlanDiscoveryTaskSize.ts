/**
 * Map Officer ballot → discovery dig taskSize (budget + floors).
 * Prefer taskBand; fall back to difficulty / planningHint / scope so migrate
 * asks do not dig on the small envelope when the band field is missing.
 */

export type PlanDiscoveryTaskSize = "small" | "medium" | "large";

export function resolvePlanDiscoveryTaskSize(assessment?: {
  taskBand?: string;
  taskBandSource?: string;
  difficulty?: string;
  planningHint?: string;
  scope?: string;
} | null): PlanDiscoveryTaskSize {
  if (assessment?.taskBandSource === "default") return "medium";
  const band = assessment?.taskBand?.trim().toLowerCase();
  if (band === "medium" || band === "large") return band;
  if (band === "xlarge" || band === "very_big") return "large";

  const difficulty = String(assessment?.difficulty ?? "")
    .trim()
    .toLowerCase();
  const hint = String(assessment?.planningHint ?? "")
    .trim()
    .toLowerCase();
  const scope = String(assessment?.scope ?? "")
    .trim()
    .toLowerCase();

  if (
    difficulty === "very_complex" ||
    difficulty === "complex" ||
    hint === "long" ||
    scope === "repository" ||
    scope === "multi_package" ||
    scope === "system"
  ) {
    return "large";
  }
  if (
    difficulty === "moderate" ||
    hint === "medium" ||
    scope === "package" ||
    scope === "folder"
  ) {
    return "medium";
  }
  return "small";
}
