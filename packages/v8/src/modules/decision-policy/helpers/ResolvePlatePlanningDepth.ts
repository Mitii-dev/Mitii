/**
 * D8 — plate-side planning depth for Agent seal (visible-class only).
 * Hint alone is not authority: large/arch/long seal; medium stays internal;
 * small/known-path stays none (no plan MD).
 */

import type { PlanningDepth } from "../contracts";
import { normalizeRouteMessage } from "./NormalizeRouteMessage";

export type PlatePlanningHint = "none" | "short" | "medium" | "long";
export type PlateTaskBand = "small" | "medium" | "large";
export type PlateDifficulty =
  | "trivial"
  | "simple"
  | "moderate"
  | "complex"
  | "very_complex";
export type PlateScope =
  | "single_location"
  | "multi_file"
  | "package"
  | "repository"
  | "workspace"
  | "unknown";

export interface ResolvePlatePlanningDepthInput {
  planningHint: PlatePlanningHint;
  taskBand?: PlateTaskBand;
  difficulty?: PlateDifficulty;
  scope?: PlateScope;
  primaryTaskIntent?: string;
  message?: string;
  /** Risk alone does not force visible (approvalMode owns risk). */
  risk?: "low" | "medium" | "high" | "critical";
}

export interface ResolvePlatePlanningDepthResult {
  planningDepth: PlanningDepth;
  reasonCodes: string[];
}

/**
 * Map ballot fields → planningDepth for SelectDecisionPlate seal.
 */
export function resolvePlatePlanningDepth(
  input: ResolvePlatePlanningDepthInput,
): ResolvePlatePlanningDepthResult {
  const reasonCodes: string[] = [];
  const band = input.taskBand ?? "small";
  const hint = input.planningHint;
  const difficulty = input.difficulty ?? "simple";
  const scope = input.scope ?? "unknown";
  const primary = (input.primaryTaskIntent ?? "").toLowerCase();
  const message =
    typeof input.message === "string"
      ? normalizeRouteMessage(input.message)
      : "";

  if (isVisibleClass({ band, hint, difficulty, scope, primary, message })) {
    if (hint === "long") reasonCodes.push("planning_hint_to_visible");
    if (band === "large") reasonCodes.push("plate_task_band_large_visible");
    if (primary === "migrate" || primary === "scaffold") {
      reasonCodes.push("plate_intent_architecture_visible");
    }
    if (scope === "repository" || scope === "workspace") {
      reasonCodes.push("plate_scope_repo_visible");
    }
    if (difficulty === "very_complex") {
      reasonCodes.push("plate_difficulty_very_complex_visible");
    }
    if (looksLikeArchitectureAsk(message)) {
      reasonCodes.push("plate_architecture_message_visible");
    }
    if (reasonCodes.length === 0) {
      reasonCodes.push("plate_visible_class");
    }
    return { planningDepth: "visible", reasonCodes };
  }

  if (
    hint === "medium" ||
    hint === "short" ||
    band === "medium" ||
    difficulty === "moderate" ||
    difficulty === "complex" ||
    scope === "multi_file" ||
    scope === "package"
  ) {
    reasonCodes.push(
      hint === "medium" || hint === "short"
        ? `planning_hint_to_internal`
        : "plate_medium_internal",
    );
    return { planningDepth: "internal", reasonCodes };
  }

  reasonCodes.push("planning_hint_to_none");
  return { planningDepth: "none", reasonCodes };
}

function isVisibleClass(params: {
  band: PlateTaskBand;
  hint: PlatePlanningHint;
  difficulty: PlateDifficulty;
  scope: PlateScope;
  primary: string;
  message: string;
}): boolean {
  if (params.hint === "long") return true;
  if (params.band === "large") return true;
  if (params.primary === "migrate" || params.primary === "scaffold") {
    return true;
  }
  if (params.scope === "repository" || params.scope === "workspace") {
    return true;
  }
  if (params.difficulty === "very_complex") return true;
  if (params.difficulty === "complex" && params.scope === "package") {
    return true;
  }
  if (looksLikeArchitectureAsk(params.message)) return true;
  if (isLongMultiOutcomeBrief(params.message)) return true;
  return false;
}

function looksLikeArchitectureAsk(message: string): boolean {
  if (!message) return false;
  return (
    /\b(architecture|migrat(e|ion)|public\s+api|irreversible|across\s+the\s+(codebase|repository))\b/i.test(
      message,
    ) ||
    (/\b(?:restructure|reorganize)\b/i.test(message) &&
      /\b(?:project|repo|repository|codebase|folder|directory|structure|layout)\b/i.test(
        message,
      ))
  );
}

function isLongMultiOutcomeBrief(message: string): boolean {
  if (message.length < 900) return false;
  const outcomes =
    (message.match(/\b(and|then|also|plus)\b/gi) ?? []).length >= 4;
  return outcomes;
}
