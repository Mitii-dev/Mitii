import type {
  DiscoveredPlanDraft,
  DiscoveredPlanStep,
  PlanArtifact,
  PlanPhase,
  PlanStep,
  PlanningParsedInput,
} from "../contracts";
import { DEFAULT_MAX_STEPS_PER_PHASE } from "../defaults";
import { filterBuildEvidenceToAskScope } from "./evidenceScope";
import { PLANNING_WORKING_SET_POLICY } from "../rules";
import {
  remapPathThroughScaffoldMapping,
  resolveScaffoldPackageMapping,
} from "./remapScaffoldChangeSurfaces";
import { normalizeRepoPathText } from "../../repository-state";

/**
 * Apply a `discover_and_plan` model draft onto the deterministic discovery
 * skeleton. Change+Verify steps are replaced (not index-overwritten) so the
 * model can add or drop rows. Discover phases are dropped — live research
 * already ran; never map draft Change rows onto Discover.
 */
export function applyDiscoveredPlanDraft(params: {
  skeleton: PlanArtifact;
  draft: DiscoveredPlanDraft;
  input: PlanningParsedInput;
}): PlanArtifact {
  const allowlist = buildTargetAllowlist(params.input);
  const grouped = groupByPhase(params.draft, allowlist, params.input);
  const phases = params.skeleton.phases
    .filter((phase) => phaseKind(phase) !== "discover")
    .map((phase) =>
      replacePhaseSteps({
        phase,
        entries: grouped.get(phaseKind(phase) as "change" | "verify") ?? [],
      }),
    );

  return {
    ...params.skeleton,
    objective:
      params.draft.objective && params.draft.objective.trim().length > 0
        ? params.draft.objective.trim()
        : params.skeleton.objective,
    openQuestions:
      params.draft.openQuestions && params.draft.openQuestions.length > 0
        ? uniqueStrings([
            ...params.skeleton.openQuestions,
            ...params.draft.openQuestions.map((question) => question.trim()),
          ]).slice(0, 8)
        : params.skeleton.openQuestions,
    phases,
  };
}

function replacePhaseSteps(params: {
  phase: PlanPhase;
  entries: DiscoveredPlanStep[];
}): PlanPhase {
  if (params.entries.length === 0) {
    return params.phase;
  }
  const fallbackRisk = params.phase.steps[0]?.riskLevel ?? "low";
  const fallbackTargets = params.phase.steps[0]?.targetRefs ?? [];
  const limit = isChangeLikePhase(params.phase)
    ? PLANNING_WORKING_SET_POLICY.maxBatchesOnPlan
    : DEFAULT_MAX_STEPS_PER_PHASE;
  const drafted: PlanStep[] = params.entries
    .slice(0, limit)
    .map((entry, index) => ({
      id: `${params.phase.id}-draft-${index + 1}`.slice(0, 64),
      intent: entry.intent,
      actionSummary: entry.actionSummary,
      targetRefs:
        entry.targetRefs.length > 0 ? entry.targetRefs : [...fallbackTargets],
      expectedOutcome: entry.expectedOutcome,
      riskLevel: fallbackRisk,
    }));
  const coveredTargets = new Set(
    drafted.flatMap((step) => step.targetRefs.map(normalizePath)),
  );
  // Keep uncovered surface rows only when they look like real edit targets —
  // never backfill discovery_root_peek / glob evidence as "Edit README.md".
  const backfill = params.phase.steps
    .filter((step) => step.id.startsWith("step-change-surface-"))
    .filter((step) => !isDiscoveryEvidenceOnlyStep(step))
    .filter((step) =>
      step.targetRefs.some((target) => !coveredTargets.has(normalizePath(target))),
    )
    .slice(0, Math.max(0, limit - drafted.length));
  return { ...params.phase, steps: [...drafted, ...backfill].slice(0, limit) };
}

function isDiscoveryEvidenceOnlyStep(step: PlanStep): boolean {
  const blob = `${step.actionSummary} ${step.intent}`.toLowerCase();
  return (
    blob.includes("discovery_root_peek") ||
    blob.includes("discovery_root_glob") ||
    blob.includes("situation_pack_surroundings")
  );
}

function groupByPhase(
  draft: DiscoveredPlanDraft,
  allowlist: readonly string[],
  input: PlanningParsedInput,
): Map<DiscoveredPlanStep["phaseHint"], DiscoveredPlanStep[]> {
  const grouped = new Map<DiscoveredPlanStep["phaseHint"], DiscoveredPlanStep[]>();
  for (const step of draft.steps) {
    const entry: DiscoveredPlanStep = {
      phaseHint: step.phaseHint,
      intent: step.intent.trim(),
      actionSummary: step.actionSummary.trim(),
      targetRefs: filterTargetRefs(step.targetRefs, allowlist, input),
      expectedOutcome: step.expectedOutcome.trim(),
    };
    const existing = grouped.get(step.phaseHint) ?? [];
    existing.push(entry);
    grouped.set(step.phaseHint, existing);
  }
  return grouped;
}

function buildTargetAllowlist(input: PlanningParsedInput): string[] {
  const scopedDiagnostics =
    filterBuildEvidenceToAskScope({
      buildEvidence: input.buildEvidence,
      targets: input.evidence.targets,
      query: input.query,
    })?.diagnostics ?? [];
  const mapping = resolveScaffoldMappingForInput(input);
  const observed = [
    ...(input.scopedRepoMap?.entries.map((entry) => entry.path) ?? []),
    ...(input.discoveryBrief?.filesRead.map((file) => file.path) ?? []),
    ...(input.discoveryBrief?.proposedChangeSurfaces.map(
      (surface) => surface.path,
    ) ?? []),
    ...scopedDiagnostics.map((diagnostic) => diagnostic.path),
  ].map(normalizePath);

  const discoveryNonThin =
    (input.discoveryBrief?.filesRead.length ?? 0) >= 1 ||
    (input.discoveryBrief?.proposedChangeSurfaces.length ?? 0) > 0;

  // After real discovery reads/surfaces, prompt-extracted targets that were
  // never observed must not stay on the write allowlist (e.g. Next `app/page.jsx`
  // mentioned in a shared prompt while discovery only saw Vite `src/App.jsx`).
  const promptTargets = discoveryNonThin
    ? []
    : [
        ...(input.discoveryBrief?.targets.map((target) => target.value) ?? []),
        ...input.evidence.targets
          .filter((target) => target.explicit)
          .map((target) => target.value),
      ].map(normalizePath);

  const raw = [
    ...observed,
    // Same-directory creates stay allowed under observed parents.
    ...(discoveryNonThin ? observed.flatMap(parentDirectories) : []),
    ...promptTargets,
  ];

  // Clone/port asks: write allowlist is the TARGET package only. Template
  // filesRead stay as evidence in the prompt, not as writable targetRefs.
  if (mapping) {
    return uniqueStrings([
      mapping.targetPrefix,
      ...raw.map((path) => remapPathThroughScaffoldMapping(path, mapping)),
    ]).filter(
      (value) =>
        value.length > 0 &&
        (value === mapping.targetPrefix ||
          value.startsWith(`${mapping.targetPrefix}/`) ||
          (!value.startsWith(`${mapping.sourcePrefix}/`) &&
            value !== mapping.sourcePrefix)),
    );
  }

  return uniqueStrings(raw).filter((value) => value.length > 0);
}

/** Ancestor directories for an observed file path (`src/App.jsx` → `src`). */
function parentDirectories(path: string): string[] {
  const parts = path.split("/").filter((part) => part.length > 0);
  if (parts.length <= 1) {
    return [];
  }
  const parents: string[] = [];
  for (let index = 1; index < parts.length; index += 1) {
    parents.push(parts.slice(0, index).join("/"));
  }
  return parents;
}

function filterTargetRefs(
  targetRefs: readonly string[],
  allowlist: readonly string[],
  input?: PlanningParsedInput,
): string[] {
  const mapping = input ? resolveScaffoldMappingForInput(input) : undefined;
  const normalized = targetRefs
    .map(normalizePath)
    .filter(Boolean)
    .map((path) =>
      mapping ? remapPathThroughScaffoldMapping(path, mapping) : path,
    );
  if (allowlist.length === 0) {
    return uniqueStrings(normalized).slice(0, 8);
  }
  return uniqueStrings(
    normalized.filter((targetRef) =>
      allowlist.some((allowed) => pathOverlaps(targetRef, allowed)),
    ),
  ).slice(0, 8);
}

function resolveScaffoldMappingForInput(input: PlanningParsedInput) {
  return resolveScaffoldPackageMapping({
    objective: input.discoveryBrief?.objective ?? input.query,
    explicitTargets: input.discoveryBrief?.targets ?? [],
    filesRead: input.discoveryBrief?.filesRead ?? [],
  });
}

function phaseKind(
  phase: PlanPhase,
): DiscoveredPlanStep["phaseHint"] | "discover" {
  const normalized = phase.name.toLowerCase();
  if (/discover|inspect|research|recon|investigate/.test(normalized)) {
    return "discover";
  }
  return /verify|test|check/.test(normalized) ? "verify" : "change";
}

function isChangeLikePhase(phase: PlanPhase): boolean {
  return phaseKind(phase) === "change";
}

function pathOverlaps(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

function normalizePath(value: string): string {
  return normalizeRepoPathText(value, { stripAtPrefix: true });
}

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values.filter((value) => value.length > 0))];
}
