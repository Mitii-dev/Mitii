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
import { peekDiscoveryFromWorkspaceRoot } from "./DiscoveryRootPeeks";
import {
  enforceDiscoveryQualityFloor,
  type EnforceDiscoveryQualityFloorResult,
} from "./EnforceDiscoveryQualityFloor";
import { filterPackFocusForObjective } from "./FilterPackFocusForObjective";
import { extractExplicitFilePaths } from "../../../modules/decision-policy";
import { runDiscoveryModelLoop } from "./RunDiscoveryModelLoop";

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

/** Paths named in the ask that plan-mode discovery should actually read. */
export function extractObjectivePeekPaths(objective: string): string[] {
  const explicit = extractExplicitFilePaths(objective);
  const extras: string[] = [];
  const lower = objective.toLowerCase();
  if (/\bpackage\.json\b|\bvitest\b|\bnpm\b|\bpnpm\b/.test(lower)) {
    extras.push("package.json");
  }
  if (/\bvitest\b|\btesting library\b|\btest(s)?\b/.test(lower)) {
    extras.push("vite.config.js", "vite.config.ts", "vitest.config.ts");
  }
  return uniquePaths([...explicit, ...extras]).slice(0, 8);
}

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
  // Plan live research must read beyond focus (package.json, tests, root).
  const grant = buildReadonlyDiscoveryGrant({
    readPaths:
      preferLive || effectiveFocus.length === 0
        ? ["."]
        : effectiveFocus,
  });

  const observation: DiscoveryObservation = input.seedObservations
    ? {
        ...input.seedObservations,
        objective: clipDiscoveryObjective(input.seedObservations.objective),
      }
    : preferLive
      ? {
          // Hints only — do not treat stale surroundings as evidence.
          ...seedFromPack(input.objective, input.pack, effectiveFocus),
          filesRead: effectiveFocus.map((path) => ({
            path,
            reason: "situation_pack_focus",
          })),
        }
      : seedFromPack(input.objective, input.pack, effectiveFocus);

  let toolCalls = 0;
  let fileReads = observation.filesRead?.length ?? 0;
  let searches = observation.searchHits?.length ?? 0;
  const reasonCodes = [
    "discovery_pass_started",
    ...focusFilter.reasonCodes,
  ];

  // Prefer live tool reads over pack-seeded path labels. In plan mode, treat
  // every focus path as unread until a real discovery_tool_read lands.
  const unreadFocus = effectiveFocus.filter((path) => {
    const reads = observation.filesRead ?? [];
    if (preferLive) {
      return !reads.some(
        (f) => f.path === path && f.reason === "discovery_tool_read",
      );
    }
    return !reads.some(
      (f) => f.path === path && f.reason !== "situation_pack_focus",
    );
  });

  // Also peek explicit path tokens from the objective (tests, package.json).
  const objectivePaths = preferLive
    ? extractObjectivePeekPaths(input.objective)
    : [];
  const peekQueue = uniquePaths([...unreadFocus, ...objectivePaths]);

  if (input.tools && peekQueue.length > 0) {
    const maxReads = Math.max(0, input.budget.maxFileReads - fileReads);
    const toPeek = peekQueue.slice(
      0,
      Math.min(maxReads, input.budget.maxToolCalls, preferLive ? 12 : 3),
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
        observation.filesRead = [
          ...(observation.filesRead ?? []).filter(
            (f) => !(f.path === path && f.reason === "situation_pack_focus"),
          ),
          { path, reason: "discovery_tool_read" },
        ];
        reasonCodes.push("discovery_tool_read_ok");
      } else {
        reasonCodes.push("discovery_tool_read_denied_or_failed");
      }
    }
  }

  // Plan mode (or no focus): always recon workspace when tools exist.
  // Prefer live even after focus peeks so manifests / tests get listed.
  const needRootPeek =
    Boolean(input.tools) &&
    (preferLive || effectiveFocus.length === 0 || toolCalls === 0) &&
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
      eventSink: input.eventSink,
      runId: input.runId,
    });
    observation.filesRead = looped.observation.filesRead;
    observation.searchHits = looped.observation.searchHits;
    observation.notes = looped.observation.notes;
    toolCalls = looped.toolCalls;
    fileReads = looped.fileReads;
    searches = looped.searches;
    modelTurns = looped.modelTurns;
    reasonCodes.push(...looped.reasonCodes);
  } else if (preferLive && !input.llm) {
    reasonCodes.push("discovery_model_loop_skipped_no_llm");
  }

  const planning = new PlanningPipeline();
  const brief = planning.compileDiscovery(observation);

  // Floor only after tool-backed peeks/loop; seed-only / no-target stays best-effort.
  const quality = enforceDiscoveryQualityFloor({
    brief,
    requireFloor: input.requireQualityFloor === true && toolCalls > 0,
    searchCount: searches,
  });

  return {
    brief,
    quality,
    toolCalls,
    fileReads,
    searches,
    modelTurns,
    grantTools: grant.allowedTools ?? [],
    reasonCodes: [
      ...reasonCodes,
      "discovery_pass_compiled",
      ...quality.reasonCodes,
    ],
  };
}
