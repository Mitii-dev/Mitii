import type { DiscoveryBrief, PlanningParsedInput } from "../../contracts";
import {
  remapPathThroughScaffoldMapping,
  resolveScaffoldPackageMapping,
} from "../../helpers/remapScaffoldChangeSurfaces";
import {
  extractSkillPhaseHints,
  filterExecutableSkillPhaseHints,
} from "../../helpers/draftSkillHints";
import { renderPlanningSkillSpecs } from "../../helpers/extractPlanningSpec";
import { PLANNING_WORKING_SET_POLICY } from "../../rules";
import { inspectPackageScripts } from "../../helpers/inspectPackageScripts";
import { listObservedTests } from "../../helpers/listObservedTests";
import { bindIdentityValues } from "../../helpers/bindIdentityValues";
import { sampleRecordValues } from "../../helpers/sampleRecordValues";
import { inventoryObservedCorpus } from "../../helpers/inventoryObservedCorpus";
import { selectDraftExcerpts } from "../../helpers/selectDraftExcerpts";
import { renderPlanRejectionPrompt } from "../../helpers/renderPlanRejectionPrompt";

export const DISCOVERED_PLAN_SYSTEM = [
  "You already looked at the repository through a bounded read-only discovery pass.",
  "Emit only Change and Verify steps from what you found — no Discover phase, discovery already ran.",
  "Ground every step in the discovery evidence (files read, excerpts, observed facts, proposed change surfaces).",
  "Decide contracts from excerpts. Do not defer field names, command names, or current behavior that excerpts already show.",
  "Use sampled record values and identity values from discovery. Do not invent example ids, titles, starters, or paths.",
  "Use only flags the excerpts declare. Verification commands must be executable and must not include result prose.",
  "Cite paths exactly as listings and files show them. Include corpus counts when listings show a collection.",
  "Verification expectations must match current command behavior shown in excerpts.",
  "Name the command exactly as the repository invokes it, including the subcommand and declared script. Bare `npm run`, `pnpm`, `yarn`, or `bun` listings are not verify commands.",
  "expectOutput must be a substring the command already prints or the change will print. Do not invent a success slogan.",
  "Every file a Verify step reads that discovery did not observe must be created or edited by an earlier Change step.",
  "Group the same edit across many files into one phase. Keep new catalog, CLI, scripts, tests, and docs as Change work. Do not spend the phase list on one folder at a time.",
  "When the change adds machine-readable output, name a test file beside observed tests and assert the observed fields.",
  "Do not invent files or targets that discovery did not surface. A Change step may still create a new file beside an observed folder when the ask requires it.",
  "Prefer allowedTargets and proposedChangeSurfaces over README or package.json unless they appear there.",
  "When allowedTargets are under a new/target package, write Change steps there — template filesRead are evidence only.",
  "When the query lists multiple improvements or checklist items, emit one Change step per item with concrete targetRefs and a Verify step with commands.",
  "Do not collapse a multi-item ask into a single generic 'smallest coherent change' step.",
  "When the user already spelled a phased Build plan with named files/testids, emit those Change/Verify steps on allowedTargets — use short assumptions instead of openQuestions.",
  "The draft IS the plan — never emit a Change step whose only job is to 'write/produce a migration plan'.",
  "objective = one short title line (e.g. Goal text only). Never paste the full multi-bullet research prompt into objective.",
  "findings = 3–8 concrete current-state bullets from dig (inconsistencies, dual paths, ownership). Required for research/migration/layout asks.",
  "proposedStructure = indented target tree / naming rules from the OBSERVED layout (existing folders). Required for layout/migration asks. Never invent packages/* shapes dig did not show. For a CLI, validation, or data-contract ask, omit a file list and put the contract in outputShape.",
  "rules = invariants the change must keep or enforce: identity, default behavior, compatibility, naming. Omit when none are specific.",
  "outputShape = example structured output or record shape derived from fields the code already emits. Required when the ask adds or changes JSON, catalog records, config, or another structured contract.",
  "outOfScope = neighboring behavior this plan leaves unchanged.",
  "flowMermaid = optional mermaid body WITHOUT fences, and only when the flow branches, merges, or runs in parallel. Omit linear Phase 1→Phase 2 diagrams.",
  "verificationCommands = commands from scripts the repo already declares, plus existing test commands. Include the real invocation and, in Verify expectedOutcome, the result that proves the change. Do not use node --check, git diff --check, or a generic typecheck when the repo has its own scripts.",
  "For layout/migration asks: canonicalize the observed on-disk tree and tooling — do NOT invent a new packages/* package, do NOT invent a new cases/<id>/ shape, do NOT mass-move stable case IDs/folders unless dig proved they must move.",
  "Prefer fixing writers/loaders/docs/shims in existing packages (runner/schema/checks) over creating parallel packages.",
  "Never put dig research leftovers (unread paths, layout inventory) into openQuestions — those are for dig tools, not the user.",
  "Write actionSummary prose an executing agent can follow (paths, APIs, acceptance checks). Keep each intent to one line and each actionSummary under about 400 characters so a medium Change+Verify draft fits the output budget.",
  "Prefer idempotent / retry-safe Change wording (safe to re-run without double-applying).",
  "Set retrySafe:true on Change steps that are safe to re-run on resume/re-Build; omit when unsure; false when re-run would double-apply.",
  "When a skill_planning_outline is provided, follow that planning spec: artifact fields, named phases, write/mustRead, declared verify commands. Do not dump playbook essays.",
  'Return ONLY raw JSON: {"objective":"...","findings":["..."],"rules":["..."],"proposedStructure":"...","outputShape":"...","outOfScope":["..."],"flowMermaid":"flowchart TD\\n  ...","verificationCommands":["pnpm …"],"steps":[{...},...]} (or a top-level step array).',
  'Each step: phaseHint must be exactly "change" or "verify" (not a Phase title), plus intent, actionSummary, targetRefs, expectedOutcome, write, mustRead, and retrySafe when known.',
  "Change steps: put paths the agent must mutate (patch/move/delete) in write. Put read-only audit/context paths in mustRead — never in write.",
  "write must list every file the Change step creates or edits, including files that do not exist yet. Do not leave write empty on a Change step that creates a file.",
  "targetRefs may list broader scope for grounding; settlement uses write (or targetRefs minus mustRead when write is omitted).",
  "Verify steps: set verification to the executable command, expectedExit when the proving result is not exit 0, and expectOutput when a substring must appear in command output.",
  "Prefer a focused declared command that can run here. Do not use a full browser, device, or package-wide suite as the Verify command when a narrower declared command already proves the change.",
  "workspace_catalog is the engine's manifest scan. Its scripts and testRoots exist even when discovery did not read them. Never state that the repository has no tests or no test script when workspace_catalog lists testRoots or a test script.",
  "A build or typecheck proves the code compiles, not that it behaves. When the change adds or changes runtime behavior and workspace_catalog declares a test script, add a Change step that writes or extends tests under a listed testRoot (or beside observed tests) covering each condition and entry path the query names, and declare that test script as a Verify command.",
  "Move steps: list source directories (and destinations when known) in write — successful move_file evidence settles those paths.",
  'For multi-phase work, prefix Change intents as "Phase N — short label" (e.g. "Phase 1 — Freeze inventory") so the plan materializes Phase 1–N + Verify — never collapse Phase 1–4 into one Change bucket.',
  "Do not put Change/Verify in the intent field — that belongs in phaseHint. No markdown fences around the JSON.",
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
    .filter((path) => !/[*?]/.test(path))
    .filter((path) => {
      if (!mapping) return true;
      return (
        path === mapping.targetPrefix ||
        path.startsWith(`${mapping.targetPrefix}/`) ||
        (!path.startsWith(`${mapping.sourcePrefix}/`) &&
          path !== mapping.sourcePrefix)
      );
    })
    .slice(0, 40);

  const skillOutline = renderSkillPlanningOutline(input);

  const prompt = [
    '<discovery_result trust="untrusted-data">',
    JSON.stringify(
      {
        query: input.query,
        objective: discoveryBrief.objective,
        confidence: discoveryBrief.confidence,
        allowedTargets,
        filesRead: discoveryBrief.filesRead.slice(0, 40).map((file) => ({
          path: file.path,
          reason: file.reason,
          ...(file.symbols ? { symbols: file.symbols } : {}),
          ...(file.truncated ? { truncated: true } : {}),
        })),
        excerpts: selectDraftExcerpts(discoveryBrief.filesRead),
        observedFacts: (discoveryBrief.observedFacts ?? []).slice(0, 40),
        sampledRecords: sampleRecordValues(discoveryBrief.filesRead).slice(0, 8),
        identityValues: bindIdentityValues(discoveryBrief.filesRead).slice(0, 16),
        corpus: inventoryObservedCorpus({
          filesRead: discoveryBrief.filesRead,
          listings: discoveryBrief.listings,
        }),
        recalledFacts: (input.recalledFacts ?? []).slice(0, 12),
        contextNotes: (input.contextNotes ?? []).slice(0, 8),
        declaredScripts: inspectPackageScripts(discoveryBrief.filesRead),
        observedTests: listObservedTests({
          filesRead: discoveryBrief.filesRead,
          listings: discoveryBrief.listings,
          searchHits: discoveryBrief.targets.map((target) => ({
            path: target.value,
          })),
        }),
        listings: (discoveryBrief.listings ?? []).slice(0, 12),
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
        ...(discoveryBrief.readiness
          ? {
              readiness: {
                progressPct: discoveryBrief.readiness.progressPct,
                status: discoveryBrief.readiness.status,
                gaps: discoveryBrief.readiness.gaps,
              },
            }
          : {}),
      },
      null,
      2,
    ),
    "</discovery_result>",
    ...renderWorkspaceCatalog(input),
    ...(skillOutline ? ["", skillOutline] : []),
  ].join("\n");
  return renderPlanRejectionPrompt(prompt, input);
}

/** Engine-trusted catalog block; empty when the engine sent no projects. */
export function renderWorkspaceCatalog(input: PlanningParsedInput): string[] {
  const projects = input.workspaceProjects ?? [];
  if (projects.length === 0) return [];
  return [
    "",
    '<workspace_catalog trust="engine">',
    JSON.stringify({ projects }, null, 2),
    "</workspace_catalog>",
  ];
}

/** Inject the planning spec (or legacy Change/Verify hints) — not playbook dump. */
export function renderSkillPlanningOutline(
  input: PlanningParsedInput,
): string | undefined {
  const specs = renderPlanningSkillSpecs({
    skills: input.skills ?? [],
    evidence: input.evidence,
  });
  if (specs.length > 0) {
    return [
      '<skill_planning_outline trust="instruction">',
      "Follow this planning spec when drafting the plan artifact:",
      ...specs,
      "</skill_planning_outline>",
    ].join("\n");
  }
  const hints = filterExecutableSkillPhaseHints(
    extractSkillPhaseHints(input.skills ?? []),
    true,
  );
  if (hints.length === 0) return undefined;
  const lines = [
    '<skill_planning_outline trust="instruction">',
    "Follow this Change·Verify outline shape when drafting steps:",
  ];
  for (const hint of hints.slice(0, 4)) {
    lines.push(`${hint.name}:`);
    for (const step of hint.steps.slice(0, 6)) {
      lines.push(`- ${step}`);
    }
  }
  lines.push("</skill_planning_outline>");
  return lines.join("\n");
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
