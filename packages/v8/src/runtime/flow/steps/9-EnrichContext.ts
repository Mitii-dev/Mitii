import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { StepContext } from "./StepContext";
import type { SituationPack } from "../../contracts/orient/SituationPack";
import type { ContextBundle } from "../../contracts/enrich/ContextBundle";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";
import {
  buildFullContextBundle,
  prioritizeOmissions,
  refreshContextBundleLight,
  retrieveEnrichMaterials,
  sectionBudgetsFromWindowPolicy,
} from "../../helpers/enrich";
import {
  ensurePhaseAllocation,
  phaseAllocationLimitsFromExecuteBudget,
  planCampaignAllocationLimits,
  getPhase,
  notebookOutcomesFromStore,
  startTaskCampaign,
  type CampaignState,
  type PhaseAllocationState,
} from "../../helpers/campaign";
import { ensureExecuteDeskFromPlan } from "../../helpers/plan/EnsureExecuteDeskFromPlan";
import { selectBriefcaseHandoffPeaks } from "../../helpers/handoff";
import { resolveOrientDepth } from "../../helpers/orient";
import { resolvePreferredSkillIdsForRun } from "../../helpers/skills/PreferredSkillIds";
import type { TaskSizeState } from "../../helpers/reliability/RunReliability";
import { selectedMemoryFactsFromItems } from "../../helpers/memory/SelectedMemoryFacts";
import type { RuntimeDecisionSketch } from "./5-Decide";

/** @deprecated Prefer ContextBundle from contracts/enrich. */
export type ContextBundleSketch = ContextBundle;

/**
 * Step 9 — Enrich → ContextBundle (S11).
 * Full enrich at loop entry; pass `light` + prior for post-mutation refresh.
 * Prefer `enrichContextWithRetrieval` when deps.enrich ports are set.
 */
export function enrichContext(
  ctx: StepContext,
  opts?: {
    mode?: "full" | "light";
    changedPaths?: readonly string[];
    diagnostics?: readonly string[];
    skillInstructions?: readonly string[];
    memoryFacts?: readonly string[];
    repoSlices?: readonly string[];
    projectRulesText?: string;
    decisionBrief?: string;
    extraReasonCodes?: readonly string[];
  },
): ContextBundle {
  const pack = ctx.store.getSlice<SituationPack>("situationPack");
  const decision = ctx.store.getSlice<RuntimeDecisionSketch>("decision");
  const mode = opts?.mode ?? "full";

  if (mode === "light") {
    const previous =
      ctx.store.getSlice<ContextBundle>("contextBundle") ??
      buildFullContextBundle({
        pack,
        route: decision?.route,
        grantProfile: decision?.grantProfile,
      });
    const bundle = refreshContextBundleLight({
      previous,
      changedPaths: opts?.changedPaths,
      diagnostics: opts?.diagnostics,
      memoryFacts: opts?.memoryFacts,
    });
    ctx.store.setSlice("contextBundle", bundle);
    ctx.store.setSlice(
      "selectedMemoryFacts",
      selectedMemoryFactsFromItems(bundle.memory?.items),
    );
    return bundle;
  }

  const planArtifact = ctx.store.getSlice<PlanArtifact>("planArtifact");
  ensureExecuteDeskFromPlan({
    store: ctx.store,
    route: decision?.route,
  });
  const campaignState = ctx.store.getSlice<CampaignState>("campaignState");
  const phasePack =
    planArtifact && decision?.route === "execute"
      ? getPhase({
          plan: planArtifact,
          campaign: campaignState,
          n: "active",
          completedOutcomes: notebookOutcomesFromStore(ctx.store),
        })
      : undefined;
  const skillIds = [
    ...new Set([
      ...(pack?.pins?.skillIds ?? []),
      ...(phasePack?.skillIds ?? []),
      ...resolvePreferredSkillIdsForRun({
        taskSize: ctx.store.getSlice<TaskSizeState>("taskSize")?.band,
        route: decision?.route,
        planningDepth: decision?.planningDepth,
        planAttached: Boolean(phasePack),
      }),
    ]),
  ];
  const skillInstructions =
    opts?.skillInstructions ??
    (skillIds.length > 0 ? skillIds.map((id) => `skill:${id}`) : undefined);

  let taskList = ctx.store.getSlice<TaskList>("taskList");
  if (
    decision?.route === "execute" &&
    !planArtifact &&
    !taskList?.items.length &&
    // An approved mutation already settled the ad-hoc ask on resume; do not
    // reopen it as a fresh "Current ask" row.
    ctx.store.getSlice<boolean>("mutationSettledOnResume") !== true
  ) {
    const seeded = startTaskCampaign(
      ctx.input.message,
      pack?.scope.focusPaths,
    );
    if (seeded) {
      ctx.store.setSlice("taskList", seeded);
      taskList = seeded;
    }
  }
  if (decision?.route === "execute" && campaignState?.activePhaseId) {
    const current = ctx.store.getSlice<PhaseAllocationState>("phaseAllocation");
    const resumePaused = ctx.input.turnKind === "continue";
    ctx.store.setSlice(
      "phaseAllocation",
      ensurePhaseAllocation({
        current,
        phaseId: campaignState.activePhaseId,
        resumePaused,
        limits: (planArtifact
          ? planCampaignAllocationLimits
          : phaseAllocationLimitsFromExecuteBudget)({
          executeBudget: ctx.store.getSlice<{
            executeBudget?: { maxModelCalls?: number; maxToolCalls?: number };
          }>("windowBand")?.executeBudget,
          run: ctx.store.getSlice<{
            run?: { maxModelCalls?: number; maxToolCalls?: number };
          }>("windowPolicy")?.run,
          grant: decision?.toolGrant?.limits,
        }),
      }),
    );
  }
  const handoffs = ctx.store.getSlice<TaskHandoffNote[]>("taskHandoffs");
  const planObjective = planArtifact?.objective;
  const peaks = selectBriefcaseHandoffPeaks({
    taskList,
    handoffs,
    planObjective,
  });

  let bundle = buildFullContextBundle({
    pack,
    route: decision?.route,
    grantProfile: decision?.grantProfile,
    decisionBrief: opts?.decisionBrief,
    skillInstructions,
    memoryFacts: opts?.memoryFacts,
    repoSlices: opts?.repoSlices,
    projectRulesText: opts?.projectRulesText,
    pinnedPaths: ctx.input.pinnedPaths ?? [],
    taskListPresent: Boolean(taskList),
    planRef: ctx.store.getSlice<{ id?: string }>("planArtifact")?.id,
    handoffPeaks: peaks,
  });

  if (opts?.extraReasonCodes && opts.extraReasonCodes.length > 0) {
    bundle = {
      ...bundle,
      reasonCodes: [...bundle.reasonCodes, ...opts.extraReasonCodes],
    };
  }

  // S11-BUDGET — omit low-priority slices against WindowPolicy section shares.
  const windowPolicy = ctx.store.getSlice<{
    sections?: {
      skillsTokens?: number;
      repositoryTokens?: number;
    };
    skills?: { budgetTokens?: number; maxSkills?: number };
    compaction?: { memoryReinjectChars?: number };
  }>("windowPolicy");
  if (windowPolicy?.sections || windowPolicy?.skills) {
    const applied = prioritizeOmissions({
      bundle,
      budgets: sectionBudgetsFromWindowPolicy(windowPolicy),
      focusPaths: pack?.scope.focusPaths ?? [],
      requiredSkillIds: skillIds,
    });
    bundle = applied.bundle;
  }

  ctx.store.setSlice("contextBundle", bundle);
  ctx.store.setSlice(
    "selectedMemoryFacts",
    selectedMemoryFactsFromItems(bundle.memory?.items),
  );
  return bundle;
}

/** Full enrich via RuntimeDependencies.enrich ports (S11-MEM / enrich ports). */
export async function enrichContextWithRetrieval(
  ctx: StepContext,
  opts?: {
    projectRulesText?: string;
    decisionBrief?: string;
  },
): Promise<ContextBundle> {
  const pack = ctx.store.getSlice<SituationPack>("situationPack");
  const decision = ctx.store.getSlice<RuntimeDecisionSketch>("decision");
  const windowPolicy = ctx.store.getSlice<{
    band?: string;
    contextWindowTokens?: number;
  }>("windowPolicy");
  const windowBand = ctx.store.getSlice<{ band?: string }>("windowBand");
  const depth = resolveOrientDepth({
    mode: ctx.mode,
    windowBand: windowBand?.band ?? windowPolicy?.band,
    contextWindowTokens:
      windowPolicy?.contextWindowTokens ?? ctx.input.contextWindowTokens,
    route: decision?.route,
    repositoryContextRequired: decision?.repositoryContextRequired === true,
  });
  ctx.store.setSlice("orientDepth", depth);

  const planArtifact = ctx.store.getSlice<PlanArtifact>("planArtifact");
  const campaignState = ctx.store.getSlice<CampaignState>("campaignState");
  const phasePack =
    planArtifact && decision?.route === "execute"
      ? getPhase({
          plan: planArtifact,
          campaign: campaignState,
          n: "active",
          completedOutcomes: notebookOutcomesFromStore(ctx.store),
        })
      : undefined;
  const skillIds = [
    ...new Set([
      ...(pack?.pins?.skillIds ?? []),
      ...(phasePack?.skillIds ?? []),
      ...resolvePreferredSkillIdsForRun({
        taskSize: ctx.store.getSlice<TaskSizeState>("taskSize")?.band,
        route: decision?.route,
        planningDepth: decision?.planningDepth,
        planAttached: Boolean(phasePack),
      }),
    ]),
  ];

  // S1-GATE — light: pin/focus stubs only; heavy: module retrieve ports.
  const phaseFiles = [
    ...(phasePack?.phase.targetRefs ?? []),
    ...(phasePack?.phase.steps.flatMap((step) => [
      ...step.targetRefs,
      ...(step.mustRead ?? []),
      ...(step.likelyModify ?? []),
    ]) ?? []),
  ];
  const leftoverCampaign =
    (ctx.store.getSlice<string[]>("leftoverCampaignPaths") ?? []).length > 0;
  const turnKind = ctx.input.turnKind ?? "new";
  const materials = await retrieveEnrichMaterials({
    ports: depth.depth === "heavy" ? ctx.deps?.enrich : undefined,
    skillIds,
    query: pack?.request?.text ?? ctx.input.message,
    focusPaths: [
      ...new Set([
        ...(pack?.scope.focusPaths ?? []),
        ...(leftoverCampaign && (turnKind === "new" || turnKind === "steer")
          ? []
          : phaseFiles),
      ]),
    ].slice(0, 16),
    route: decision?.route,
    indexOnly:
      leftoverCampaign && (turnKind === "new" || turnKind === "steer"),
    maxSkills: depth.maxSkills,
    maxMemory: depth.maxMemory,
    maxRepo: depth.maxRepo,
  });

  return enrichContext(ctx, {
    skillInstructions: materials.skillInstructions,
    memoryFacts: materials.memoryFacts,
    repoSlices: materials.repoSlices,
    projectRulesText: opts?.projectRulesText,
    decisionBrief: opts?.decisionBrief,
    extraReasonCodes: [...depth.reasonCodes, ...materials.reasonCodes],
  });
}
