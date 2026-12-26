import type {
  DiscoveryBrief,
  DiscoveryChangeSurface,
  PlanStep,
} from "../contracts";
import { PLANNING_WORKING_SET_POLICY } from "../rules";
import {
  constraintExcludesSurface,
  isUnnamedFollowOrFocusEvidence,
} from "./DiscoveryEvidenceReasons";
import { clipPhrase, step } from "./draftPlanShared";

export function buildDiscoveryChangeSteps(
  discoveryBrief: DiscoveryBrief | undefined,
  risk: PlanStep["riskLevel"],
  ask?: { query?: string; constraints?: readonly string[] },
): PlanStep[] {
  const surfaces = discoveryBrief?.proposedChangeSurfaces ?? [];
  if (surfaces.length === 0) {
    return [];
  }
  const query = ask?.query ?? discoveryBrief?.objective ?? "";
  const constraints = ask?.constraints ?? [];
  return surfaces
    .filter((surface) => !isExcludedDiscoverySurface(surface, query, constraints))
    .slice(0, PLANNING_WORKING_SET_POLICY.maxBatchesOnPlan)
    .map((surface, index) => discoverySurfaceStep(surface, index, risk));
}

function surfaceActionSummary(surface: DiscoveryChangeSurface): string {
  const evidence = surface.evidence.trim();
  const provenanceOnly =
    /^(?:discovery_|situation_pack_|focus_path|entrypoint|related|read)\b/i.test(
      evidence,
    ) || evidence === surface.path;
  if (!evidence || provenanceOnly) {
    return `${surface.actionHint} ${surface.path}.`;
  }
  return `${surface.actionHint} ${surface.path}. ${evidence}`;
}

function isExcludedDiscoverySurface(
  surface: DiscoveryChangeSurface,
  query: string,
  constraints: readonly string[],
): boolean {
  if (
    isUnnamedFollowOrFocusEvidence(surface.evidence, [surface.path], query)
  ) {
    return true;
  }
  return constraintExcludesSurface(constraints, surface.path, surface.actionHint);
}

export function discoverySurfaceStep(
  surface: DiscoveryChangeSurface,
  index: number,
  risk: PlanStep["riskLevel"],
): PlanStep {
  return step(
    `step-change-surface-${index + 1}`,
    clipPhrase(`${surface.actionHint} ${surface.path}`, 200),
    [surface.path],
    clipPhrase(surfaceActionSummary(surface), 1_000),
    `The requested change on ${surface.path} is applied without unrelated edits.`,
    surface.riskLevel === "low" ? risk : surface.riskLevel,
  );
}
