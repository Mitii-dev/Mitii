import type { DiscoveryBrief, PlanningParsedInput } from "../../contracts";
import {
  remapPathThroughScaffoldMapping,
  resolveScaffoldPackageMapping,
} from "../../helpers/remapScaffoldChangeSurfaces";
import { PLANNING_WORKING_SET_POLICY } from "../../rules";

export const DISCOVERED_PLAN_SYSTEM = [
  "You already looked at the repository through a bounded read-only discovery pass.",
  "Emit only Change and Verify steps from what you found — no Discover phase, discovery already ran.",
  "Ground every step in the discovery evidence (files read, proposed change surfaces).",
  "Do not invent files or targets that discovery did not surface.",
  "Prefer allowedTargets and proposedChangeSurfaces over README or package.json unless they appear there.",
  "When allowedTargets are under a new/target package, write Change steps there — template filesRead are evidence only.",
  "When the query lists multiple improvements or checklist items, emit one Change step per item with concrete targetRefs and a Verify step with commands.",
  "Do not collapse a multi-item ask into a single generic 'smallest coherent change' step.",
  "When the user already spelled a phased Build plan with named files/testids, emit those Change/Verify steps on allowedTargets — use short assumptions instead of openQuestions.",
  "Return ONLY a raw JSON object matching the schema (phaseHint, intent, actionSummary, targetRefs, expectedOutcome). No markdown fences.",
].join("\n");

export function renderDiscoveredPlanUserPrompt(params: {
  input: PlanningParsedInput;
  discoveryBrief: DiscoveryBrief;
}): string {
  const { input, discoveryBrief } = params;
  const mapping = resolveScaffoldPackageMapping({
    objective: discoveryBrief.objective || input.query,
    explicitTargets: discoveryBrief.targets,
    filesRead: discoveryBrief.filesRead,
  });
  const remappedReads = discoveryBrief.filesRead.map((file) =>
    mapping
      ? remapPathThroughScaffoldMapping(file.path, mapping)
      : file.path,
  );
  const allowedTargets = uniquePaths([
    ...(input.knownPathHints ?? []),
    ...(input.scopedRepoMap?.entries ?? []).map((entry) => entry.path),
    ...discoveryBrief.proposedChangeSurfaces.map((surface) => surface.path),
    // For clone/port, advertise remapped write paths — not the template paths.
    ...(mapping ? remappedReads : discoveryBrief.filesRead.map((file) => file.path)),
    ...(mapping ? [mapping.targetPrefix] : []),
    ...(input.contextReviewed ?? []).map((ref) => ref.ref),
  ])
    .filter((path) => {
      if (!mapping) return true;
      return (
        path === mapping.targetPrefix ||
        path.startsWith(`${mapping.targetPrefix}/`) ||
        (!path.startsWith(`${mapping.sourcePrefix}/`) &&
          path !== mapping.sourcePrefix)
      );
    })
    .slice(0, 24);

  return [
    '<discovery_result trust="untrusted-data">',
    JSON.stringify(
      {
        query: input.query,
        objective: discoveryBrief.objective,
        confidence: discoveryBrief.confidence,
        allowedTargets,
        filesRead: discoveryBrief.filesRead.slice(0, 20),
        ...(mapping
          ? {
              scaffoldMapping: {
                sourcePrefix: mapping.sourcePrefix,
                targetPrefix: mapping.targetPrefix,
                note: "Write Change targetRefs under targetPrefix; filesRead are the template.",
              },
            }
          : {}),
        targets: discoveryBrief.targets.slice(0, 20),
        proposedChangeSurfaces: discoveryBrief.proposedChangeSurfaces.slice(
          0,
          PLANNING_WORKING_SET_POLICY.maxBatchesOnPlan,
        ),
        discoveredConstraints: discoveryBrief.discoveredConstraints.slice(0, 10),
        verificationHints: discoveryBrief.verificationHints.slice(0, 10),
        openQuestions: discoveryBrief.openQuestions.slice(0, 8),
      },
      null,
      2,
    ),
    "</discovery_result>",
  ].join("\n");
}

function uniquePaths(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const path of paths) {
    const normalized = path.trim().replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}
