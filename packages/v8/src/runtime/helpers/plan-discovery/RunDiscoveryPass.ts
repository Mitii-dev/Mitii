/**
 * S3A.2 bounded readonly discovery pump (§6.2).
 * Seeds from SituationPack; optional tool peeks under discovery budget + readonly grant.
 * Plan mode prefers live research over stale pack focus.
 */

import type { LlmPort } from "../../../modules/model-gateway";
import {
  PLANNING_SCHEMA_VERSION,
  PlanningPipeline,
  type DiscoveryBrief,
  type DiscoveryObservation,
} from "../../../modules/planning";
import type { DiscoveryPassBudget } from "../../../modules/window-budget";
import type { SituationPack } from "../../contracts/orient/SituationPack";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import { buildReadonlyDiscoveryGrant } from "./BuildReadonlyDiscoveryGrant";
import { isDependencyManifestPath } from "./DependencyManifests";
import { peekDiscoveryFromWorkspaceRoot } from "./DiscoveryRootPeeks";
import {
  enforceDiscoveryQualityFloor,
  type EnforceDiscoveryQualityFloorResult,
} from "./EnforceDiscoveryQualityFloor";
import { filterPackFocusForObjective } from "./FilterPackFocusForObjective";
import { extractObjectivePeekPaths } from "./ObjectivePeekPaths";
import {
  resolveDiscoveryReadiness,
  type DiscoveryReadiness,
} from "./DiscoveryReadiness";
import {
  DISCOVERY_DIG_LOOP_READ_REASON,
  DISCOVERY_FOCUS_PEEK_REASON,
} from "./PlanDiscoveryQuality";
import { runDiscoveryModelLoop } from "./RunDiscoveryModelLoop";
import { recordDiscoveryRead } from "./recordDiscoveryRead";
import { followDiscoveryImports } from "./followDiscoveryImports";
import { completeDiscoverySamples } from "./completeDiscoverySamples";
import { navigateDiscoverySymbols } from "./navigateDiscoverySymbols";

export interface RunDiscoveryPassInput {
  objective: string;
  pack?: SituationPack;
  budget: DiscoveryPassBudget;
  /** When set, peeks read_file for unread focus paths (capped). */
  tools?: RuntimeToolExecutorPort;
  /** Plan/Agent research loop — same LLM as planning drafts. */
  llm?: LlmPort;
  requireQualityFloor?: boolean;
  /** Pre-seeded observations (tests / host). */
  seedObservations?: DiscoveryObservation;
  /**
   * Plan mode: drop unrelated pack focus and always run live peeks when tools
   * exist so discovery is not seed-only stale evidence.
   */
  preferLiveResearch?: boolean;
  /**
   * Replan after writes: frozen focus paths miss new files, so reads go
   * workspace-wide. Write fences stay on mutationPathScopes.
   */
  replanAfterWrites?: boolean;
  /**
   * Scales dig-until-floor thresholds (large needs more productive reads).
   * Used when preferLiveResearch keeps digging past early natural stops.
   */
  taskSize?: "small" | "medium" | "large" | string;
  /** Assessed primary intent; a `dependency` ask also peeks its root manifest. */
  primaryIntent?: string;
  eventSink?: RuntimeEventSink;
  runId?: string;
}

export interface RunDiscoveryPassResult {
  brief: DiscoveryBrief;
  quality: EnforceDiscoveryQualityFloorResult;
  toolCalls: number;
  fileReads: number;
  searches: number;
  modelTurns?: number;
  /** Dig progress for plan MD / improvise (W3c). */
  readiness?: DiscoveryReadiness;
  grantTools: string[];
  reasonCodes: string[];
}

/** DiscoveryBrief / DiscoveryObservation objective contract max. */
export const DISCOVERY_OBJECTIVE_MAX_CHARS = 1_000;

/** Clamp long user prompts so discovery observation parse never throws too_big. */
export function clipDiscoveryObjective(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length === 0) {
    return "Discover repository evidence for planning";
  }
  if (trimmed.length <= DISCOVERY_OBJECTIVE_MAX_CHARS) {
    return trimmed;
  }
  return `${trimmed.slice(0, DISCOVERY_OBJECTIVE_MAX_CHARS - 1)}…`;
}

export function discoveryUsesWorkspaceReads(input: {
  preferLive: boolean;
  focusPaths: readonly string[];
  taskSize?: string;
  replanAfterWrites?: boolean;
}): boolean {
  if (input.preferLive || input.replanAfterWrites === true) return true;
  if (input.focusPaths.length === 0) return true;
  const size = (input.taskSize ?? "").trim().toLowerCase();
  return size === "medium" || size === "large" || size === "xlarge";
}

function uniquePaths(paths: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const path of paths) {
    const key = path.replace(/\\/g, "/").toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(path);
  }
  return out;
}

export { extractObjectivePeekPaths };

function seedFromPack(
  objective: string,
  pack: SituationPack | undefined,
  focusPaths: readonly string[],
): DiscoveryObservation {
  const surroundings = pack?.navigation?.surroundings ?? [];
  const filesRead = [
    ...focusPaths.map((path) => ({
      path,
      reason: "situation_pack_focus",
    })),
    // Surroundings only when not preferring live-only seed (caller filters).
    ...surroundings.slice(0, 8).map((path) => ({
      path,
      reason: "situation_pack_surroundings",
    })),
  ];
  const explicitTargets = focusPaths.map((value) => ({
    kind: (value.includes(".") ? "file" : "folder") as "file" | "folder",
    value,
    reason: "focus_path",
    explicit: true,
  }));

  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: clipDiscoveryObjective(objective),
    filesRead,
    searchHits: [],
    explicitTargets,
    constraints: pack?.request?.intentCues?.constraintSnippets ?? [],
    verificationHints: [],
    notes: [],
  };
}

/**
 * Run a budgeted discovery pass and compile a DiscoveryBrief via planning facade.
 */
export async function runDiscoveryPass(
  input: RunDiscoveryPassInput,
): Promise<RunDiscoveryPassResult> {
  const preferLive = input.preferLiveResearch === true;
  const packFocus = input.pack?.scope.focusPaths ?? [];
  const focusFilter = preferLive
    ? filterPackFocusForObjective({
        objective: input.objective,
        focusPaths: packFocus,
      })
    : {
        focusPaths: [...packFocus],
        droppedStale: 0,
        reasonCodes: [] as string[],
      };

  const effectiveFocus = focusFilter.focusPaths;
  const workspaceWideReads = discoveryUsesWorkspaceReads({
    preferLive,
    focusPaths: effectiveFocus,
    taskSize: input.taskSize,
    replanAfterWrites: input.replanAfterWrites === true,
  });
  // Plan live research and medium+ execute must read beyond frozen focus
  // (package.json, tests, newly created files). Write fences stay separate.
  // W8b: medium+ unlocks dig dry-run checks (run_readonly_command).
  const namedPaths = extractObjectivePeekPaths(input.objective, {
    primaryIntent: input.primaryIntent,
    knownPaths: input.pack?.navigation?.surroundings,
  });
  const grant = buildReadonlyDiscoveryGrant({
    readPaths: workspaceWideReads
      ? ["."]
      : uniquePaths([...effectiveFocus, ...namedPaths]),
    taskSize: input.taskSize,
  });

  const observation: DiscoveryObservation = input.seedObservations
    ? {
        ...input.seedObservations,
        objective: clipDiscoveryObjective(input.seedObservations.objective),
      }
    : preferLive
      ? {
          // Hints only — pack paths stay in explicitTargets, not filesRead.
          // Counting situation_pack_* as fileReads exhausted dig budgets before
          // any tool loop (mitii-bench migration soak: immediate hard cap).
          ...seedFromPack(input.objective, input.pack, effectiveFocus),
          filesRead: [],
        }
      : seedFromPack(input.objective, input.pack, effectiveFocus);

  let toolCalls = 0;
  // Budget counters track real tool usage only — never pack seed labels.
  let fileReads = countBudgetFileReads(observation.filesRead ?? []);
  let searches = observation.searchHits?.length ?? 0;
  const reasonCodes = [
    "discovery_pass_started",
    ...focusFilter.reasonCodes,
    ...(grant.allowedTools?.includes("run_readonly_command")
      ? (["discovery_dry_run_checks_enabled"] as const)
      : []),
  ];

  // Prefer live tool reads over pack-seeded path labels. In plan mode, treat
  // every focus path as unread until a dig-loop or focus-peek read lands.
  const unreadFocus = effectiveFocus.filter((path) => {
    const reads = observation.filesRead ?? [];
    if (preferLive) {
      return !reads.some(
        (f) =>
          f.path === path &&
          (f.reason === DISCOVERY_DIG_LOOP_READ_REASON ||
            f.reason === DISCOVERY_FOCUS_PEEK_REASON),
      );
    }
    return !reads.some(
      (f) => f.path === path && f.reason !== "situation_pack_focus",
    );
  });

  // Peek ask-named files, including README, even on the small focus grant.
  const peekQueue = uniquePaths([...unreadFocus, ...namedPaths]);

  // Leave headroom so the dig model loop can still call tools after peeks.
  const digReserveTools = preferLive
    ? Math.min(8, Math.max(4, Math.floor(input.budget.maxToolCalls / 2)))
    : 0;
  const digReserveReads = preferLive
    ? Math.min(8, Math.max(4, Math.floor(input.budget.maxFileReads / 2)))
    : 0;

  if (input.tools && peekQueue.length > 0) {
    const maxReads = Math.max(
      0,
      input.budget.maxFileReads - fileReads - digReserveReads,
    );
    const maxPeekTools = Math.max(
      0,
      input.budget.maxToolCalls - toolCalls - digReserveTools,
    );
    const toPeek = peekQueue.slice(
      0,
      Math.min(maxReads, maxPeekTools, preferLive ? 12 : 3),
    );
    for (const path of toPeek) {
      if (toolCalls >= input.budget.maxToolCalls) break;
      if (fileReads >= input.budget.maxFileReads) break;
      const result = await input.tools.execute({
        toolId: "read_file",
        args: { path },
        grant,
        invocationId: `discovery_read_${toolCalls + 1}`,
      });
      toolCalls += 1;
      fileReads += 1;
      if (result.ok) {
        // Focus peeks are warm-start only — dig floors use dig-loop provenance.
        observation.filesRead = (observation.filesRead ?? []).filter(
          (f) => !(f.path === path && f.reason === "situation_pack_focus"),
        );
        recordDiscoveryRead(
          observation,
          result.output,
          path,
          DISCOVERY_FOCUS_PEEK_REASON,
        );
        reasonCodes.push("discovery_focus_peek_ok");
      } else {
        reasonCodes.push("discovery_focus_peek_denied_or_failed");
      }
    }
  }

  // Plan mode (or no focus): always recon workspace when tools exist.
  // Prefer live even after focus peeks so manifests / tests get listed.
  const needRootPeek =
    Boolean(input.tools) &&
    (preferLive ||
      workspaceWideReads ||
      effectiveFocus.length === 0 ||
      toolCalls === 0) &&
    toolCalls < input.budget.maxToolCalls &&
    fileReads < input.budget.maxFileReads;

  if (needRootPeek && input.tools) {
    const rooted = await peekDiscoveryFromWorkspaceRoot({
      observation,
      tools: input.tools,
      grant,
      budget: input.budget,
      toolCalls,
      fileReads,
      searches,
      objective: input.objective,
    });
    observation.filesRead = rooted.observation.filesRead;
    observation.searchHits = rooted.observation.searchHits;
    toolCalls = rooted.toolCalls;
    fileReads = rooted.fileReads;
    searches = rooted.searches;
    reasonCodes.push(...rooted.reasonCodes);
    if (rooted.reasonCodes.every((c) => !c.startsWith("discovery_root_"))) {
      reasonCodes.push("discovery_seed_only");
    }
  } else if (!input.tools) {
    reasonCodes.push("discovery_seed_only");
  } else if (toolCalls === 0) {
    reasonCodes.push("discovery_seed_only");
  }

  // Agent-like research: multi-turn model+tools under the discovery budget.
  // Plan mode (preferLiveResearch) always attempts this when llm+tools exist.
  let modelTurns = 0;
  let digProgressPct: number | undefined;
  let digReadyToDraft: boolean | undefined;
  let digGaps: string[] | undefined;
  const runModelLoop =
    Boolean(input.llm) &&
    Boolean(input.tools) &&
    input.budget.maxModelTurns > 0 &&
    (preferLive || toolCalls === 0 || fileReads < 2);

  if (runModelLoop && input.llm && input.tools) {
    const looped = await runDiscoveryModelLoop({
      objective: input.objective,
      observation,
      budget: input.budget,
      llm: input.llm,
      tools: input.tools,
      grant,
      toolCalls,
      fileReads,
      searches,
      requireToolsFirst: preferLive || fileReads === 0,
      // Plan live research: dig until floor or hard stop (no forever loop).
      keepDiggingUntilFloor: preferLive,
      taskSize: input.taskSize,
      eventSink: input.eventSink,
      runId: input.runId,
    });
    observation.filesRead = looped.observation.filesRead;
    observation.searchHits = looped.observation.searchHits;
    observation.notes = looped.observation.notes;
    observation.verificationHints = looped.observation.verificationHints;
    observation.listings = looped.observation.listings;
    toolCalls = looped.toolCalls;
    fileReads = looped.fileReads;
    searches = looped.searches;
    modelTurns = looped.modelTurns;
    digProgressPct = looped.progressPct;
    digReadyToDraft = looped.readyToDraft;
    digGaps = looped.gaps;
    reasonCodes.push(...looped.reasonCodes);
    if (input.tools) {
      const followed = await followDiscoveryImports({
        observation,
        tools: input.tools,
        grant,
        toolCalls,
        fileReads,
        maxToolCalls: input.budget.maxToolCalls + 12,
        maxFileReads: input.budget.maxFileReads + 12,
      });
      toolCalls = followed.toolCalls;
      fileReads = followed.fileReads;
      reasonCodes.push("discovery_imports_followed");
      const sampled = await completeDiscoverySamples({
        observation,
        tools: input.tools,
        grant,
        toolCalls,
        fileReads,
        maxToolCalls: input.budget.maxToolCalls + 18,
        maxFileReads: input.budget.maxFileReads + 18,
      });
      toolCalls = sampled.toolCalls;
      fileReads = sampled.fileReads;
      reasonCodes.push("discovery_samples_completed");
      const navigated = await navigateDiscoverySymbols({
        observation,
        tools: input.tools,
        grant,
        toolCalls,
        maxToolCalls: input.budget.maxToolCalls + 30,
      });
      toolCalls = navigated.toolCalls;
      reasonCodes.push("discovery_symbols_navigated");
    }
  } else if (preferLive && !input.llm) {
    reasonCodes.push("discovery_model_loop_skipped_no_llm");
  }

  const planning = new PlanningPipeline();
  const compiled = planning.compileDiscovery(observation);

  // Floor only after tool-backed peeks/loop; seed-only / no-target stays best-effort.
  const quality = enforceDiscoveryQualityFloor({
    brief: compiled,
    requireFloor: input.requireQualityFloor === true && toolCalls > 0,
    searchCount: searches,
    ...(input.primaryIntent === "dependency"
      ? { isChangeSurface: isDependencyManifestPath }
      : {}),
  });

  const readiness =
    digProgressPct != null || preferLive
      ? resolveDiscoveryReadiness({
          progressPct: digProgressPct,
          readyToDraft: digReadyToDraft,
          gaps: digGaps,
          reasonCodes,
        })
      : undefined;
  if (readiness) {
    reasonCodes.push(
      `discovery_readiness_${readiness.status}`,
      `discovery_readiness_pct_${readiness.progressPct}`,
    );
  }

  const brief = readiness
    ? {
        ...compiled,
        readiness: {
          progressPct: readiness.progressPct,
          status: readiness.status,
          gaps: readiness.gaps,
        },
        // Keep dig leftover gaps off openQuestions — they are research TODOs,
        // not user clarify chips (mitii-bench soak false "read cases/" ask).
        openQuestions: compiled.openQuestions.slice(0, 12),
      }
    : compiled;

  return {
    brief,
    quality,
    toolCalls,
    fileReads,
    searches,
    modelTurns,
    ...(readiness ? { readiness } : {}),
    grantTools: grant.allowedTools ?? [],
    reasonCodes: [
      ...reasonCodes,
      "discovery_pass_compiled",
      ...quality.reasonCodes,
    ],
  };
}

/** Budget file-read counter — excludes situation_pack_* seed labels. */
export function countBudgetFileReads(
  filesRead: readonly { path: string; reason?: string }[],
): number {
  let count = 0;
  for (const file of filesRead) {
    const reason = file.reason ?? "";
    if (reason.startsWith("situation_pack")) continue;
    if (
      reason === DISCOVERY_DIG_LOOP_READ_REASON ||
      reason === DISCOVERY_FOCUS_PEEK_REASON ||
      reason === "discovery_root_peek" ||
      reason.startsWith("discovery_")
    ) {
      count += 1;
    }
  }
  return count;
}
