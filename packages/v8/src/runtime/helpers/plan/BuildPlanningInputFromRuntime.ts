import { PLANNING_SCHEMA_VERSION } from "../../../modules/planning/constants";
import {
  impactReportsFromImports,
  type DiscoveryBrief,
  PLANNING_OBSERVED_COMMAND_OUTPUTS_MAX,
  type PlanningInput,
  type PlanningObservedCommandOutput,
  type PlanningPriorRejection,
  type PlanningSkillHint,
  type PlanningWorkspaceProject,
} from "../../../modules/planning";
import type { TaskDirectionAssessment } from "../../contracts/assess/TaskDirectionAssessment";
import type { SituationPack } from "../../contracts/orient/SituationPack";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";

/**
 * Map runtime SituationPack + ballot + decision → PlanningInput (S3A).
 */
export function buildPlanningInputFromRuntime(params: {
  pack?: SituationPack;
  assessment: TaskDirectionAssessment;
  decision: RuntimeDecisionSketch;
  mode: "ask" | "plan" | "agent";
  discoveryBrief?: DiscoveryBrief;
  recalledFacts?: readonly string[];
  contextNotes?: readonly string[];
  impactReports?: PlanningInput["impactReports"];
  /**
   * W6 — when dig already ran in runtime, skip Planning's Discover phase
   * (mirrors former engine enrichment `skipDiscover: true`).
   */
  skipDiscover?: boolean;
  /** Runtime size slice wins over a defaulted officer band. */
  runtimeTaskSize?: "small" | "medium" | "large";
  /** Catalog bodies loaded before the draft. Id-only pins stay unused. */
  skills?: readonly PlanningSkillHint[];
  /** Why the plan gate refused this run's previous draft (one replan only). */
  priorRejection?: PlanningPriorRejection;
  /** Process-tool summaries recorded earlier in this run (command, exit, output). */
  toolSummaries?: readonly RecordedCommandSummary[];
}): PlanningInput {
  const { pack, assessment, decision, mode } = params;
  const query = pack?.request?.text ?? pack?.requestText ?? "";
  const impactReports =
    params.impactReports && params.impactReports.length > 0
      ? params.impactReports
      : impactReportsFromImports(params.discoveryBrief?.filesRead ?? []);
  const focus = pack?.scope.focusPaths ?? [];
  const workspaceProjects = workspaceProjectsFromPack(pack, focus);
  const observedCommandOutputs = observedCommandOutputsFromSummaries(
    params.toolSummaries,
  );

  const route =
    decision.route === "answer" ||
    decision.route === "repository_answer" ||
    decision.route === "direct_answer"
      ? "plan"
      : decision.route;
  const planningRoute =
    route === "plan" || route === "execute" ? route : "plan";

  const clarity = mapClarity(assessment.clarityConfidence);

  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    query: query.length > 0 ? query : "plan the requested work",
    mode,
    route: planningRoute,
    planningDepth:
      decision.planningDepth === "visible" ||
      decision.planningDepth === "internal" ||
      decision.planningDepth === "none"
        ? decision.planningDepth
        : "internal",
    evidence: {
      primaryIntent: assessment.primaryTaskIntent,
      secondaryIntents: assessment.secondaryTaskIntents ?? [],
      interactionIntent: assessment.interactionIntent,
      scope: assessment.scope,
      complexity: assessment.difficulty,
      risk: assessment.risk,
      clarity,
      taskSize: params.runtimeTaskSize ?? assessment.taskBand,
      targets: focus.map((value) => ({
        kind: value.includes(".") ? "file" : "folder",
        value,
        explicit: true,
      })),
      constraints: pack?.request?.intentCues?.constraintSnippets ?? [],
      requestedOutcomes: [],
      recommendsPlanning: assessment.planningHint !== "none",
      recommendsVerification: assessment.interactionIntent === "act",
      changeImpact: [],
    },
    knownPathHints: focus.slice(0, 16),
    skills:
      params.skills && params.skills.length > 0
        ? [...params.skills]
        : (pack?.pins?.skillIds ?? []).map((id) => ({
            id,
            content: id,
          })),
    ...(params.discoveryBrief
      ? { discoveryBrief: params.discoveryBrief }
      : {}),
    ...(clipPlanningNotes(params.recalledFacts, 16).length > 0
      ? { recalledFacts: clipPlanningNotes(params.recalledFacts, 16) }
      : {}),
    ...(clipPlanningNotes(params.contextNotes, 12).length > 0
      ? { contextNotes: clipPlanningNotes(params.contextNotes, 12) }
      : {}),
    ...(impactReports.length > 0
      ? { impactReports: impactReports.slice(0, 40) }
      : {}),
    ...(params.priorRejection ? { priorRejection: params.priorRejection } : {}),
    ...(workspaceProjects.length > 0 ? { workspaceProjects } : {}),
    ...(observedCommandOutputs.length > 0 ? { observedCommandOutputs } : {}),
    ...(params.skipDiscover || params.discoveryBrief
      ? {
          strategyOverride: {
            schemaVersion: 1 as const,
            strategy: "discover_and_plan" as const,
            rationale: params.discoveryBrief
              ? "Runtime discovery pass already produced a DiscoveryBrief."
              : "Host requested skipDiscover after external dig.",
            skipDiscover: true,
            useBuildEvidence: false,
          },
        }
      : {}),
  };
}

export type RecordedCommandSummary = {
  summary?: string;
  outputExcerpt?: string;
  exitCode?: number;
};

/**
 * Latest recorded process outputs, inside the planning input limits. Long
 * output keeps its tail, where runners print their summary lines.
 */
export function observedCommandOutputsFromSummaries(
  rows: readonly RecordedCommandSummary[] | undefined,
): PlanningObservedCommandOutput[] {
  const observed: PlanningObservedCommandOutput[] = [];
  for (const row of rows ?? []) {
    const output = row.outputExcerpt?.trim();
    if (!output) continue;
    observed.push({
      command: (row.summary?.trim() || "command").slice(0, 1_000),
      output: output.length > 4_000 ? output.slice(-4_000) : output,
      ...(typeof row.exitCode === "number" ? { exitCode: row.exitCode } : {}),
    });
  }
  return observed.slice(-PLANNING_OBSERVED_COMMAND_OUTPUTS_MAX);
}

const MAX_PLANNING_PROJECTS = 8;
const MAX_PLANNING_SCRIPTS = 24;

/**
 * Catalog projects for planning, inside the planning input limits. With more
 * projects than fit, the workspace root and projects owning a focus path win.
 */
export function workspaceProjectsFromPack(
  pack: SituationPack | undefined,
  focusPaths: readonly string[],
): PlanningWorkspaceProject[] {
  const projects = pack?.projects ?? [];
  const rank = (id: string): number => {
    if (id === "." || id === "") return 0;
    return focusPaths.some((path) => path === id || path.startsWith(`${id}/`))
      ? 1
      : 2;
  };
  return [...projects]
    .map((project, index) => ({ project, index }))
    .sort((a, b) => rank(a.project.id) - rank(b.project.id) || a.index - b.index)
    .slice(0, MAX_PLANNING_PROJECTS)
    .map(({ project }) => {
      const scripts = Object.fromEntries(
        Object.entries(project.scripts ?? {})
          .slice(0, MAX_PLANNING_SCRIPTS)
          .map(([name, command]) => [name, command.slice(0, 300)]),
      );
      return {
        id: project.id.slice(0, 500),
        ...(project.packageManager
          ? { packageManager: project.packageManager.slice(0, 40) }
          : {}),
        ...(Object.keys(scripts).length > 0 ? { scripts } : {}),
        ...(project.testRoots && project.testRoots.length > 0
          ? { testRoots: project.testRoots.slice(0, 8) }
          : {}),
      };
    });
}

/** Keep recalled notes inside the planning input string limits. */
function clipPlanningNotes(
  values: readonly string[] | undefined,
  maxItems: number,
): string[] {
  if (!values || values.length === 0) return [];
  return values
    .map((value) => value.trim().slice(0, 500))
    .filter((value) => value.length > 0)
    .slice(0, maxItems);
}

/** Map Officer clarityConfidence (0–1 number or legacy enum) → plan clarity. */
export function mapClarity(
  clarityConfidence: unknown,
): "clear" | "partially_clear" | "unclear" {
  if (typeof clarityConfidence === "number" && Number.isFinite(clarityConfidence)) {
    if (clarityConfidence >= 0.75) return "clear";
    if (clarityConfidence >= 0.45) return "partially_clear";
    return "unclear";
  }
  const raw = String(clarityConfidence ?? "")
    .trim()
    .toLowerCase();
  if (raw === "low" || raw === "unclear") return "unclear";
  if (raw === "medium" || raw === "partial" || raw === "partially_clear") {
    return "partially_clear";
  }
  return "clear";
}
