/**
 * Deterministic dig inventory: top-level workspace sketch + optional corpus globs.
 * Grounds layout claims so dig cannot claim cases/ is missing when it is on disk.
 */
import type { ToolGrant } from "../../../modules/decision-policy";
import type { RepositoryStateReference } from "../../../modules/repository-state";
import type { WindowPolicy } from "../../../modules/window-budget";

import type { DiscoveryPassBudget } from "../modules/plan-discovery";
import type { AgentReasonCode } from "../contracts";
import {
  createDiscoveryObservationCollector,
  discoveryBudgetRemaining,
} from "../internal/discovery";
import type { EventBus } from "../internal/EventBus";
import type { RunBudgetTracker } from "../internal/RunBudget";
import type { AgentEngineRuntime } from "./runtime";
import { executeDiscoveryToolCall } from "./pinDiscoveryTools";

const LAYOUT_QUERY =
  /\b(?:case|cases|folder|layout|directory|starters?|fixtures?|suites?|catalog|authoring|migrate|migration|corpus)\b/i;

const LAYOUT_GLOBS = [
  "cases/**/task.yaml",
  "starters/**/package.json",
  "catalog/catalog.json",
  "docs/AUTHORING.md",
  "docs/CHECKS.md",
] as const;

export type DiscoveryLayoutInventoryResult = {
  workspaceSketch?: string;
  layoutSeedPaths: string[];
};

export function queryNeedsLayoutInventory(query: string): boolean {
  return LAYOUT_QUERY.test(query.trim());
}

export async function runDiscoveryLayoutInventory(params: {
  runtime: AgentEngineRuntime;
  runId: string;
  bus: EventBus;
  budget: RunBudgetTracker;
  collector: ReturnType<typeof createDiscoveryObservationCollector>;
  grant: ToolGrant;
  workspaceRoot: string;
  pinnedState: RepositoryStateReference | undefined;
  windowPolicy: WindowPolicy;
  query: string;
  forceExploration: boolean;
  discoveryBudget: DiscoveryPassBudget;
  signal: AbortSignal;
  reasonCodes: AgentReasonCode[];
}): Promise<DiscoveryLayoutInventoryResult> {
  const needsLayout =
    params.forceExploration || queryNeedsLayoutInventory(params.query);
  if (!needsLayout) {
    return { layoutSeedPaths: [] };
  }
  if (
    !discoveryBudgetRemaining(params.collector) ||
    params.signal.aborted ||
    params.collector.toolCalls >= params.discoveryBudget.maxToolCalls
  ) {
    return { layoutSeedPaths: [] };
  }

  const listed = await executeDiscoveryToolCall(params.runtime, {
    runId: params.runId,
    bus: params.bus,
    budget: params.budget,
    collector: params.collector,
    grant: params.grant,
    workspaceRoot: params.workspaceRoot,
    pinnedState: params.pinnedState,
    windowPolicy: params.windowPolicy,
    toolName: "list_directory",
    argumentsValue: { path: "." },
  });
  const listedOk = listed?.status === "succeeded";
  params.reasonCodes.push(
    listedOk ? "discovery_layout_root_listed" : "discovery_layout_root_failed",
  );

  const topLevel = entryNames(listed?.output).slice(0, 40);
  const sketchLines = ["."];
  for (const name of topLevel) {
    sketchLines.push(`├── ${name}`);
  }
  const workspaceSketch =
    topLevel.length > 0 ? sketchLines.join("\n").slice(0, 2_000) : undefined;

  const layoutSeedPaths: string[] = [];
  const seen = new Set<string>();
  const pushSeed = (path: string) => {
    const key = path.replace(/\\/g, "/").toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    layoutSeedPaths.push(path);
  };

  if (
    discoveryBudgetRemaining(params.collector) &&
    params.collector.searches < params.discoveryBudget.maxSearches &&
    !params.signal.aborted
  ) {
    for (const pattern of LAYOUT_GLOBS) {
      if (
        !discoveryBudgetRemaining(params.collector) ||
        params.collector.searches >= params.discoveryBudget.maxSearches ||
        params.signal.aborted
      ) {
        break;
      }
      const globbed = await executeDiscoveryToolCall(params.runtime, {
        runId: params.runId,
        bus: params.bus,
        budget: params.budget,
        collector: params.collector,
        grant: params.grant,
        workspaceRoot: params.workspaceRoot,
        pinnedState: params.pinnedState,
        windowPolicy: params.windowPolicy,
        toolName: "glob_files",
        argumentsValue: { pattern, maxResults: 80 },
      });
      if (globbed?.status !== "succeeded") continue;
      params.reasonCodes.push("discovery_layout_glob_ok");
      for (const path of globMatches(globbed.output).slice(0, 48)) {
        pushSeed(path);
      }
      if (layoutSeedPaths.length >= 48) break;
    }
  }

  return {
    ...(workspaceSketch ? { workspaceSketch } : {}),
    layoutSeedPaths,
  };
}

function entryNames(output: unknown): string[] {
  if (!output || typeof output !== "object") return [];
  const entries = (output as { entries?: unknown }).entries;
  if (!Array.isArray(entries)) return [];
  const names: string[] = [];
  for (const entry of entries) {
    if (typeof entry === "string") {
      if (!entry.startsWith(".")) names.push(entry);
      continue;
    }
    if (entry && typeof entry === "object" && "name" in entry) {
      const name = (entry as { name?: unknown }).name;
      if (typeof name === "string" && name.length > 0 && !name.startsWith(".")) {
        names.push(name);
      }
    }
  }
  return names;
}

function globMatches(output: unknown): string[] {
  if (!output || typeof output !== "object") return [];
  const matches = (output as { matches?: unknown }).matches;
  if (!Array.isArray(matches)) return [];
  const paths: string[] = [];
  for (const match of matches) {
    if (typeof match === "string") {
      paths.push(match);
      continue;
    }
    if (match && typeof match === "object" && "path" in match) {
      const path = (match as { path?: unknown }).path;
      if (typeof path === "string" && path.length > 0) {
        paths.push(path);
      }
    }
  }
  return paths;
}
