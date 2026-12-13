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
import { filterUserFacingEvidenceGaps } from "./digResearchGaps";
import { shortPlanObjective } from "./draftPlanEvidence";
import {
  assessDraftAntiInvent,
  collectObservedPathRoots,
  filterInventedPackageTargets,
  filterInventedVerificationCommands,
  isLayoutCanonicalizeAsk,
} from "./draftAntiInvent";
import { materializeDraftPhases } from "./materializeDraftPhases";
import {
  discoveryIsGrounded,
  filterGenericOpenQuestions,
} from "./filterGenericOpenQuestions";
import { filterPlanOutOfScope } from "./filterPlanOutOfScope";
import { preferDeclaredVerificationCommands } from "./preferDeclaredVerificationCommands";
import { reviseGroundedDimensions } from "./reviseGroundedDimensions";
import { fillStepMustRead } from "./fillStepMustRead";
import { groundOutputShape } from "./groundOutputShape";
import { attachStepSymbols } from "./attachStepSymbols";
import { cleanVerificationCommands } from "./cleanVerificationCommands";
import { dropInventedFlagCommands } from "./dropInventedFlagCommands";
import { isGenericRisk, isGenericRollback } from "./planMarkdownFormat";
import { attachPlanEvidenceFindings } from "./attachPlanEvidenceFindings";
import { filterPlanVerificationCommands } from "./filterPlanVerificationCommands";
import { selectPlanVerificationChecks } from "./selectPlanVerificationChecks";

/**
 * Apply a `discover_and_plan` model draft onto the deterministic discovery
 * skeleton. Change+Verify steps are replaced (not index-overwritten) so the
 * model can add or drop rows. Discover phases are dropped — live research
 * already ran; never map draft Change rows onto Discover.
 *
 * When Change intents / flowMermaid name Phase 1–N, those become real plan
 * phases instead of one flat Change bucket.
 */
export function applyDiscoveredPlanDraft(params: {
  skeleton: PlanArtifact;
  draft: DiscoveredPlanDraft;
  input: PlanningParsedInput;
}): PlanArtifact {
  const allowlist = buildTargetAllowlist(params.input);
  const antiInvent = assessDraftAntiInvent({
    draft: params.draft,
    input: params.input,
  });
  const observedRoots = collectObservedPathRoots(params.input);
  const sanitizedDraft = sanitizeDraft({
    draft: params.draft,
    inventedPackages: antiInvent.inventedPaths,
    observedRoots,
    query: params.input.query,
  });
  const grouped = groupByPhase(sanitizedDraft, allowlist, params.input);
  const changeEntries = grouped.get("change") ?? [];
  const verifyEntries = grouped.get("verify") ?? [];

  const skeletonChange = params.skeleton.phases.find(
    (phase) => phaseKind(phase) === "change",
  );
  const fallbackRisk = skeletonChange?.steps[0]?.riskLevel ?? "low";

  const materialized = materializeDraftPhases({
    changeSteps: changeEntries,
    verifySteps: verifyEntries,
    flowMermaid: sanitizedDraft.flowMermaid,
    fallbackRisk,
  });

  const phases =
    materialized?.phases ??
    params.skeleton.phases
      .filter((phase) => phaseKind(phase) !== "discover")
      .map((phase) =>
        replacePhaseSteps({
          phase,
          entries: grouped.get(phaseKind(phase) as "change" | "verify") ?? [],
        }),
      );

  // Dig assessor gaps stay on discoveryReadiness — never promote research
  // TODOs ("cases/ layout unread") into user-facing openQuestions / clarify.
  const openQuestions = filterGenericOpenQuestions(
    uniqueStrings([
      ...params.skeleton.openQuestions,
      ...(sanitizedDraft.openQuestions ?? []).map((question) => question.trim()),
    ]),
    discoveryIsGrounded(params.input.discoveryBrief),
  ).slice(0, 12);
  const findings = uniqueStrings([
    ...(params.skeleton.findings ?? []),
    ...(sanitizedDraft.findings ?? []).map((item) => item.trim()),
  ]).slice(0, 16);
  const draftObjective = sanitizedDraft.objective?.trim();
  const proposedStructure = sanitizedDraft.proposedStructure?.trim();
  const rules = uniqueStrings(
    (sanitizedDraft.rules ?? []).map((item) => item.trim()),
  ).slice(0, 16);
  const outputShape = groundOutputShape(
    sanitizedDraft.outputShape?.trim(),
    params.input.discoveryBrief?.filesRead ?? [],
  );
  const outOfScope = filterPlanOutOfScope(
    uniqueStrings(
      (sanitizedDraft.outOfScope ?? []).map((item) => item.trim()),
    ),
  ).slice(0, 12);
  const flowMermaid = sanitizedDraft.flowMermaid?.trim();
  const verificationCommands = resolveVerificationCommands({
    draftCommands: sanitizedDraft.verificationCommands ?? [],
    input: params.input,
    inventedPackages: antiInvent.inventedPaths,
  });

  const applied: PlanArtifact = {
    ...params.skeleton,
    objective:
      draftObjective && draftObjective.length > 0
        ? shortPlanObjective(draftObjective, 200)
        : params.skeleton.objective,
    findings,
    ...(proposedStructure
      ? { proposedStructure: proposedStructure.slice(0, 4000) }
      : {}),
    ...(rules.length > 0 ? { rules } : {}),
    ...(outputShape ? { outputShape: outputShape.slice(0, 4000) } : {}),
    ...(outOfScope.length > 0 ? { outOfScope } : {}),
    ...(flowMermaid ? { flowMermaid: flowMermaid.slice(0, 4000) } : {}),
    verification: {
      ...params.skeleton.verification,
      checks: uniqueStrings([
        ...params.skeleton.verification.checks,
        ...selectPlanVerificationChecks(params.input.discoveryBrief),
      ]).slice(0, 20),
      ...(outputShape && params.skeleton.verification.manualQa.length === 0
        ? {
            manualQa: [
              "Confirm an empty match returns an empty result.",
            ],
          }
        : {}),
      ...(verificationCommands.length > 0
        ? { commands: verificationCommands }
        : {}),
    },
    openQuestions,
    phases: phases.map((phase) => ({
      ...phase,
      steps: phase.steps.map((step) => {
        const write =
          step.write && step.write.length > 0
            ? [...step.write]
            : [...step.targetRefs];
        return {
          ...step,
          targetRefs: [...step.targetRefs],
          ...(write.length > 0 ? { write } : {}),
        };
      }),
    })),
    risks: params.skeleton.risks.filter((risk) => !isGenericRisk(risk.summary)),
    ...(params.skeleton.rollback && !isGenericRollback(params.skeleton.rollback)
      ? { rollback: params.skeleton.rollback }
      : {}),
    ...(params.input.discoveryBrief?.readiness
      ? {
          discoveryReadiness: {
            progressPct: params.input.discoveryBrief.readiness.progressPct,
            status: params.input.discoveryBrief.readiness.status,
            gaps: filterUserFacingEvidenceGaps(
              params.input.discoveryBrief.readiness.gaps,
            ),
          },
        }
      : params.skeleton.discoveryReadiness
        ? { discoveryReadiness: params.skeleton.discoveryReadiness }
        : {}),
  };

  if (applied.rollback && isGenericRollback(applied.rollback)) {
    delete applied.rollback;
  }

  return attachPlanEvidenceFindings(
    attachStepSymbols(
      fillStepMustRead(
        reviseGroundedDimensions(applied, params.input),
        params.input.discoveryBrief?.filesRead ?? [],
      ),
      params.input.discoveryBrief?.filesRead ?? [],
    ),
    params.input.discoveryBrief,
  );
}

function sanitizeDraft(params: {
  draft: DiscoveredPlanDraft;
  inventedPackages: readonly string[];
  observedRoots: readonly string[];
  query: string;
}): DiscoveredPlanDraft {
  const stripInvented = params.inventedPackages.length > 0;
  const steps = params.draft.steps.map((step) => ({
    ...step,
    targetRefs: stripInvented
      ? filterInventedPackageTargets(step.targetRefs, params.observedRoots)
      : [...step.targetRefs],
    ...(step.write
      ? {
          write: stripInvented
            ? filterInventedPackageTargets(step.write, params.observedRoots)
            : [...step.write],
        }
      : {}),
    ...(step.mustRead
      ? {
          mustRead: stripInvented
            ? filterInventedPackageTargets(step.mustRead, params.observedRoots)
            : [...step.mustRead],
        }
      : {}),
  }));

  let proposedStructure = params.draft.proposedStructure;
  if (
    proposedStructure &&
    stripInvented &&
    isLayoutCanonicalizeAsk(params.query)
  ) {
    for (const pkg of params.inventedPackages) {
      if (proposedStructure.toLowerCase().includes(pkg.toLowerCase())) {
        proposedStructure = undefined;
        break;
      }
    }
  }

  return {
    ...params.draft,
    steps,
    proposedStructure,
  };
}

function resolveVerificationCommands(params: {
  draftCommands: readonly string[];
  input: PlanningParsedInput;
  inventedPackages: readonly string[];
}): string[] {
  const fromDraft = filterInventedVerificationCommands(
    cleanVerificationCommands(params.draftCommands.map((item) => item.trim())),
    params.inventedPackages,
  );
  const fromHints = (params.input.discoveryBrief?.verificationHints ?? [])
    .map((hint) => hint.command?.trim() ?? "")
    .filter((value) => value.length > 0);

  const merged = uniqueStrings([...fromDraft, ...fromHints]);
  const hasRepoScript = merged.some((command) =>
    /^(pnpm|npm|yarn|bun)\b/.test(command),
  );
  const filtered = merged
    .filter((command) => {
      if (!hasRepoScript) return true;
      return !/^(node --check|git diff --check)\b/.test(command);
    })
    .slice(0, 12);
  return filterPlanVerificationCommands(
    dropInventedFlagCommands(
      preferDeclaredVerificationCommands(
        filtered,
        params.input.discoveryBrief,
      ),
      params.input.discoveryBrief,
    ),
    params.input.query,
  );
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
    .filter((entry) => !isDiscoveryEvidenceOnlyDraft(entry))
    .slice(0, limit)
    .map((entry, index) => {
      const targetRefs =
        entry.targetRefs.length > 0 ? entry.targetRefs : [...fallbackTargets];
      const write =
        entry.write && entry.write.length > 0 ? [...entry.write] : [...targetRefs];
      const mustRead = (entry.mustRead ?? []).filter(
        (path) => !write.includes(path),
      );
      return {
        id: `${params.phase.id}-draft-${index + 1}`.slice(0, 64),
        intent: entry.intent,
        actionSummary: entry.actionSummary,
        targetRefs,
        ...(write.length > 0 ? { write } : {}),
        ...(mustRead.length > 0 ? { mustRead } : {}),
        expectedOutcome: entry.expectedOutcome,
        riskLevel: fallbackRisk,
        ...(typeof entry.retrySafe === "boolean"
          ? { retrySafe: entry.retrySafe }
          : {}),
      };
    });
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
    blob.includes("discovery_tool_read") ||
    blob.includes("discovery_root_peek") ||
    blob.includes("discovery_root_glob") ||
    blob.includes("situation_pack_surroundings")
  );
}

function isDiscoveryEvidenceOnlyDraft(step: DiscoveredPlanStep): boolean {
  const blob =
    `${step.actionSummary} ${step.intent} ${step.expectedOutcome}`.toLowerCase();
  return (
    blob.includes("discovery_tool_read") ||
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
    if (isDiscoveryEvidenceOnlyDraft(step)) {
      continue;
    }
    const targetRefs = filterTargetRefs(step.targetRefs, allowlist, input);
    const write = filterTargetRefs(step.write ?? [], allowlist, input);
    const mustRead = filterTargetRefs(step.mustRead ?? [], allowlist, input);
    const entry: DiscoveredPlanStep = {
      phaseHint: step.phaseHint,
      intent: step.intent.trim(),
      actionSummary: step.actionSummary.trim(),
      targetRefs,
      ...(write.length > 0 ? { write } : {}),
      ...(mustRead.length > 0 ? { mustRead } : {}),
      expectedOutcome: step.expectedOutcome.trim(),
      ...(typeof step.retrySafe === "boolean"
        ? { retrySafe: step.retrySafe }
        : {}),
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
