import type { RequestUnderstandingResult } from "../../request-understanding";
import type { WindowPolicy } from "../../window-budget";
import { resolveWindowBudgetBand } from "../../window-budget";

import type {
  DecisionReasonCode,
  ExecutionRoute,
  PlanningDepth,
} from "../contracts";
import { DECISION_POLICY_THRESHOLDS } from "../rules";
import {
  isBroadSharedScopeRepair,
  shouldRecommendChangeImpact,
} from "./ClassifySharedScopeRepair";
import { resolveFastPath } from "./ResolveFastPath";
import { EXECUTION_ROUTE } from "../constants";
import { normalizeRouteMessage } from "./NormalizeRouteMessage";

export interface PlanningDepthResolution {
  planningDepth: PlanningDepth;
  reasonCodes: DecisionReasonCode[];
}

export function resolvePlanningDepth(params: {
  mode: "ask" | "plan" | "agent";
  route: ExecutionRoute;
  understanding: RequestUnderstandingResult;
  message: string;
  windowPolicy?: WindowPolicy;
}): PlanningDepthResolution {
  const { mode, route, understanding, message } = params;
  const { taskAnalysis, intent } = understanding;
  const reasonCodes: DecisionReasonCode[] = [];
  const primary = intent.classification.primaryTaskIntent;

  appendChangeImpactRecommend({
    reasonCodes,
    route,
    primaryTaskIntent: primary,
    taskAnalysis,
    message,
    windowPolicy: params.windowPolicy,
  });

  if (
    route === EXECUTION_ROUTE.CLARIFY ||
    route === EXECUTION_ROUTE.ANSWER ||
    route === EXECUTION_ROUTE.DIRECT_ANSWER ||
    route === EXECUTION_ROUTE.REPOSITORY_ANSWER
  ) {
    return { planningDepth: "none", reasonCodes };
  }

  if (route === EXECUTION_ROUTE.DIAGNOSE) {
    if (
      taskAnalysis.complexity === "complex" ||
      taskAnalysis.complexity === "very_complex" ||
      taskAnalysis.scope === "repository" ||
      taskAnalysis.scope === "workspace"
    ) {
      reasonCodes.push("multi_file_internal_plan");
      return { planningDepth: "internal", reasonCodes };
    }
    return { planningDepth: "none", reasonCodes };
  }

  if (mode === "plan" || route === EXECUTION_ROUTE.PLAN) {
    reasonCodes.push("explicit_plan_request");
    return { planningDepth: "visible", reasonCodes };
  }

  // Architecture / large impl before Officer — mis-sized Officer medium must
  // not bury package-scale or architecture asks.
  if (
    isArchitectureScale(taskAnalysis, primary, message) ||
    isLargeImplementationScale(taskAnalysis, primary, message)
  ) {
    if (isArchitectureScale(taskAnalysis, primary, message)) {
      reasonCodes.push("architecture_visible_plan");
    } else {
      reasonCodes.push("large_implementation_visible_plan");
    }
    return {
      planningDepth: isVisiblePlanAffordable(params.windowPolicy)
        ? "visible"
        : "internal",
      reasonCodes,
    };
  }

  if (
    mode === "agent" &&
    route === EXECUTION_ROUTE.EXECUTE &&
    isBroadSharedScopeRepair({
      primaryTaskIntent: primary,
      taskAnalysis,
      message,
    })
  ) {
    if (isVisiblePlanAffordable(params.windowPolicy)) {
      reasonCodes.push("broad_repair_visible_plan");
      return { planningDepth: "visible", reasonCodes };
    }
    reasonCodes.push("multi_file_internal_plan");
    return { planningDepth: "internal", reasonCodes };
  }

  // Long / multi-outcome briefs before Officer medium→internal. BillBuddy-class
  // asks are often Officer-medium + long text; visible must win.
  if (mode === "agent" && route === EXECUTION_ROUTE.EXECUTE) {
    const longPrompt = resolveLongPromptPlanningDepth({
      message,
      windowPolicy: params.windowPolicy,
    });
    if (longPrompt?.planningDepth === "visible") {
      reasonCodes.push(...longPrompt.reasonCodes);
      return { planningDepth: "visible", reasonCodes };
    }
    if (
      isMultiOutcomeCampaignAsk(message) &&
      isVisiblePlanAffordable(params.windowPolicy)
    ) {
      reasonCodes.push("multi_outcome_campaign_visible_plan");
      return { planningDepth: "visible", reasonCodes };
    }
  }

  // Officer taskSize / planningHint → plan-then-finish (before localized shortcuts).
  const officerPlan = resolveOfficerTaskSizePlanningDepth({
    taskAnalysis,
    windowPolicy: params.windowPolicy,
  });
  if (officerPlan && mode === "agent" && route === EXECUTION_ROUTE.EXECUTE) {
    reasonCodes.push(...officerPlan.reasonCodes);
    return {
      planningDepth: officerPlan.planningDepth,
      reasonCodes,
    };
  }

  if (mode === "agent" && route === EXECUTION_ROUTE.EXECUTE) {
    const longPrompt = resolveLongPromptPlanningDepth({
      message,
      windowPolicy: params.windowPolicy,
    });
    if (longPrompt) {
      reasonCodes.push(...longPrompt.reasonCodes);
      return {
        planningDepth: longPrompt.planningDepth,
        reasonCodes,
      };
    }
  }

  // Unknown size is not small. Internal planning owns the run until size is known.
  if (
    mode === "agent" &&
    route === EXECUTION_ROUTE.EXECUTE &&
    taskAnalysis.taskSize == null
  ) {
    reasonCodes.push("multi_file_internal_plan");
    return { planningDepth: "internal", reasonCodes };
  }

  // Fast path: small, clear asks naming explicit file paths skip plan +
  // discovery (the execution seed binds the paths for the mutate loop).
  if (mode === "agent" && route === EXECUTION_ROUTE.EXECUTE) {
    const fastPath = resolveFastPath({
      mode,
      route,
      understanding,
      message,
      changeImpactRecommended: reasonCodes.includes("change_impact_recommended"),
    });
    if (fastPath.eligible) {
      reasonCodes.push("fast_path_explicit_paths");
      return { planningDepth: "none", reasonCodes };
    }
  }

  // Small agent work stays on execute with a short brief.
  if (mode === "agent" && route === EXECUTION_ROUTE.EXECUTE) {
    if (isSmallAgentWork(taskAnalysis)) {
      reasonCodes.push("simple_localized_no_visible_plan");
      return { planningDepth: "none", reasonCodes };
    }
    if (taskAnalysis.taskSize === "small") {
      reasonCodes.push("multi_file_internal_plan");
      return { planningDepth: "internal", reasonCodes };
    }
    const medium = mediumVisibleDepth(
      params.windowPolicy,
      "officer_task_size_plan",
    );
    reasonCodes.push(...medium.reasonCodes);
    return { planningDepth: medium.planningDepth, reasonCodes };
  }

  if (isSimpleLocalized(taskAnalysis)) {
    reasonCodes.push("simple_localized_no_visible_plan");
    return { planningDepth: "none", reasonCodes };
  }

  if (
    taskAnalysis.scope === "multi_file" ||
    taskAnalysis.scope === "package" ||
    taskAnalysis.complexity === "moderate" ||
    taskAnalysis.complexity === "complex" ||
    taskAnalysis.recommendsPlanning
  ) {
    const medium = mediumVisibleDepth(
      params.windowPolicy,
      "officer_task_size_plan",
    );
    reasonCodes.push(...medium.reasonCodes);
    return { planningDepth: medium.planningDepth, reasonCodes };
  }

  reasonCodes.push("simple_localized_no_visible_plan");
  return { planningDepth: "none", reasonCodes };
}

function appendChangeImpactRecommend(params: {
  reasonCodes: DecisionReasonCode[];
  route: ExecutionRoute;
  primaryTaskIntent: string;
  taskAnalysis: RequestUnderstandingResult["taskAnalysis"];
  message: string;
  windowPolicy?: WindowPolicy;
}): void {
  if (!isChangeImpactAffordable(params.windowPolicy)) {
    return;
  }
  if (
    !shouldRecommendChangeImpact({
      route: params.route,
      primaryTaskIntent: params.primaryTaskIntent,
      taskAnalysis: params.taskAnalysis,
      message: params.message,
    })
  ) {
    return;
  }
  if (!params.reasonCodes.includes("change_impact_recommended")) {
    params.reasonCodes.push("change_impact_recommended");
  }
}

function isSimpleLocalized(
  taskAnalysis: RequestUnderstandingResult["taskAnalysis"],
): boolean {
  const lowComplexity =
    taskAnalysis.complexity === "trivial" ||
    taskAnalysis.complexity === "simple";
  const localized =
    taskAnalysis.scope === "single_location" ||
    (taskAnalysis.estimatedFilesAffected?.maximum !== undefined &&
      taskAnalysis.estimatedFilesAffected.maximum <= 1);
  const lowRisk =
    taskAnalysis.risk === "low" || taskAnalysis.risk === "medium";

  return lowComplexity && localized && lowRisk && taskAnalysis.risk !== "critical";
}

/**
 * Map RU Officer taskSize / planningHint to planningDepth.
 * Medium/large (and medium/long hints) plan early. Small/short is a floor
 * applied later for agent execute — never steals broad_repair / architecture.
 */
function resolveOfficerTaskSizePlanningDepth(params: {
  taskAnalysis: RequestUnderstandingResult["taskAnalysis"];
  windowPolicy?: WindowPolicy;
}): PlanningDepthResolution | null {
  const { taskAnalysis } = params;
  const size = taskAnalysis.taskSize;
  const hint = taskAnalysis.planningHint;

  const explicitOfficerSignal =
    hint === "medium" ||
    hint === "long" ||
    size === "medium" ||
    size === "large";

  if (!explicitOfficerSignal) {
    return null;
  }

  const wantVisible =
    hint === "long" ||
    hint === "medium" ||
    size === "large" ||
    size === "medium";

  if (wantVisible && isVisiblePlanAffordable(params.windowPolicy)) {
    return {
      planningDepth: "visible",
      reasonCodes: ["officer_task_size_plan"],
    };
  }

  return {
    planningDepth: "internal",
    reasonCodes: ["officer_task_size_plan", "multi_file_internal_plan"],
  };
}

function isSmallAgentWork(
  taskAnalysis: RequestUnderstandingResult["taskAnalysis"],
): boolean {
  if (taskAnalysis.taskSize === "medium" || taskAnalysis.taskSize === "large") {
    return false;
  }
  if (
    taskAnalysis.planningHint === "medium" ||
    taskAnalysis.planningHint === "long"
  ) {
    return false;
  }
  const simple =
    taskAnalysis.complexity === "trivial" ||
    taskAnalysis.complexity === "simple";
  const estimatedMax = taskAnalysis.estimatedFilesAffected?.maximum;
  const fewFiles = estimatedMax === undefined || estimatedMax <= 2;
  if (taskAnalysis.taskSize !== "small") {
    return false;
  }
  if ((taskAnalysis.planningHint ?? "none") !== "none") {
    return false;
  }
  const localized =
    taskAnalysis.scope === "single_location" ||
    taskAnalysis.scope === "unknown";
  return simple && (localized || fewFiles);
}

function mediumVisibleDepth(
  windowPolicy: WindowPolicy | undefined,
  reason: DecisionReasonCode,
): PlanningDepthResolution {
  if (isVisiblePlanAffordable(windowPolicy)) {
    return { planningDepth: "visible", reasonCodes: [reason] };
  }
  return {
    planningDepth: "internal",
    reasonCodes: [reason, "multi_file_internal_plan"],
  };
}

function isLargeImplementationScale(
  taskAnalysis: RequestUnderstandingResult["taskAnalysis"],
  primary: string,
  message: string,
): boolean {
  if (primary !== "feature" && primary !== "refactor") {
    return false;
  }
  const packageScale =
    taskAnalysis.scope === "package" ||
    taskAnalysis.scope === "repository" ||
    taskAnalysis.scope === "workspace";
  if (!packageScale) {
    return false;
  }
  const estimatedMax = taskAnalysis.estimatedFilesAffected?.maximum;
  const largeByEstimate =
    estimatedMax !== undefined && estimatedMax >= 6;
  const largeByComplexity =
    taskAnalysis.complexity === "complex" ||
    taskAnalysis.complexity === "very_complex";
  const largeByMessage =
    /\b(entire|whole|full)\s+(package|module|library|builder|framework)\b/i.test(
      message,
    ) ||
    /\bimplement\s+(the\s+)?(entire|whole|full)\b/i.test(message) ||
    /\b(greenfield|from\s+scratch|like\s+\w+)\b/i.test(message);
  return (
    largeByEstimate ||
    (largeByComplexity && packageScale) ||
    (largeByMessage && packageScale) ||
    (taskAnalysis.recommendsPlanning && packageScale && largeByComplexity)
  );
}

function isArchitectureScale(
  taskAnalysis: RequestUnderstandingResult["taskAnalysis"],
  primary: string,
  message: string,
): boolean {
  if (primary === "migrate" || primary === "scaffold") {
    return true;
  }
  if (taskAnalysis.risk === "high" || taskAnalysis.risk === "critical") {
    return true;
  }
  // Breadth is not size: small, simple work keeps its depth even when the
  // scope is repository-wide (e.g. a git index operation).
  if (
    (taskAnalysis.scope === "repository" ||
      taskAnalysis.scope === "workspace") &&
    !isSmallAgentWork(taskAnalysis)
  ) {
    return true;
  }
  if (taskAnalysis.complexity === "very_complex") {
    return true;
  }
  if (
    /\b(architecture|migrat(e|ion)|public\s+api|irreversible|across\s+the\s+(codebase|repository))\b/i.test(
      message,
    )
  ) {
    return true;
  }
  if (
    primary === "refactor" &&
    /\b(?:restructure|reorganize)\b/i.test(message) &&
    /\b(?:project|repo|repository|codebase|folder|directory|structure|layout)\b/i.test(
      message,
    )
  ) {
    return true;
  }
  return false;
}

function resolveLongPromptPlanningDepth(params: {
  message: string;
  windowPolicy?: WindowPolicy;
}): PlanningDepthResolution | null {
  const text = normalizeRouteMessage(params.message);
  const length = text.length;
  if (length === 0) {
    return null;
  }

  const band = resolveWindowBudgetBand(
    params.windowPolicy?.contextWindowTokens ?? 64_000,
  );
  const internalChars =
    DECISION_POLICY_THRESHOLDS.longPromptInternalPlanChars[band];
  const visibleChars =
    DECISION_POLICY_THRESHOLDS.longPromptVisiblePlanChars[band];

  if (length >= visibleChars && isVisiblePlanAffordable(params.windowPolicy)) {
    return {
      planningDepth: "visible",
      reasonCodes: ["long_prompt_visible_plan"],
    };
  }

  if (length >= internalChars) {
    return {
      planningDepth: "internal",
      reasonCodes: ["long_prompt_internal_plan"],
    };
  }

  return null;
}

/**
 * Multi-deliverable campaign ask (generic): several outcome sections / done
 * criteria, not a single localized edit. Used to force visible planning.
 */
export function isMultiOutcomeCampaignAsk(message: string): boolean {
  const text = normalizeRouteMessage(message);
  if (text.length < 900) {
    return false;
  }
  const bullets =
    text.match(/(?:^|\n)\s*(?:[-*•]|\d+[.)])\s+\S+/g)?.length ?? 0;
  const sectionMarkers =
    text.match(
      /(?:^|\n)\s*(?:what i need|done means|finish |bring |cover |update |billing|layout|docs?\b)/gim,
    )?.length ?? 0;
  const surfaceWords =
    text.match(
      /\b(?:desktop|tablet|mobile|cross[- ]?device|ci|readme|regression|smoke|e2e|end-to-end)\b/gi,
    )?.length ?? 0;
  if (/(?:done means|what i need done)/i.test(text) && bullets >= 3) {
    return true;
  }
  if (sectionMarkers >= 3 && bullets >= 4) {
    return true;
  }
  if (surfaceWords >= 4 && bullets >= 4 && text.length >= 1_500) {
    return true;
  }
  return false;
}

function isVisiblePlanAffordable(windowPolicy?: WindowPolicy): boolean {
  return windowPolicy?.planning.visiblePlanAffordable !== false;
}

function isChangeImpactAffordable(windowPolicy?: WindowPolicy): boolean {
  return windowPolicy?.planning.changeImpactAffordable !== false;
}
