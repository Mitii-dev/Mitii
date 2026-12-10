import type { DiscoveryObservation } from "../../../modules/planning";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";
import type { RuntimeToolExecutorPort } from "../../ports/RuntimeToolExecutorPort";
import { continueTruncatedDiscoveryRead } from "./continueTruncatedDiscoveryRead";
import {
  recordDiscoveryDryRunCheck,
  type DiscoveryToolExecution,
} from "./ExecuteDiscoveryTool";
import { DISCOVERY_DIG_LOOP_READ_REASON } from "./PlanDiscoveryQuality";
import { recordDiscoveryListing } from "./recordDiscoveryListing";
import { recordDiscoveryRead } from "./recordDiscoveryRead";
import { recordDiscoverySearchHits } from "./recordDiscoverySearchHits";
import { recordDiscoveryPrecisionResult } from "./recordDiscoveryPrecisionResult";

export type DiscoveryLoopCounters = {
  toolCalls: number;
  fileReads: number;
  searches: number;
};

/**
 * Apply one discovery tool result onto the observation and counters.
 */
export async function applyDiscoveryLoopResult(params: {
  executed: DiscoveryToolExecution;
  ok: boolean;
  observation: DiscoveryObservation;
  counters: DiscoveryLoopCounters;
  reasonCodes: string[];
  lastGaps: string[];
  tools: RuntimeToolExecutorPort;
  grant: GrantSurface;
  invocationId: string;
  maxFileReads: number;
}): Promise<{ counters: DiscoveryLoopCounters; lastGaps: string[] }> {
  const counters = { ...params.counters };
  let lastGaps = params.lastGaps;
  const { executed, observation, reasonCodes } = params;

  if (executed.kind === "read" && executed.path && params.ok) {
    counters.fileReads += 1;
    const captured = recordDiscoveryRead(
      observation,
      executed.outputText,
      executed.path,
      DISCOVERY_DIG_LOOP_READ_REASON,
    );
    for (const item of captured) {
      if (
        item.truncated &&
        item.nextStartLine &&
        counters.fileReads < params.maxFileReads
      ) {
        const continued = await continueTruncatedDiscoveryRead({
          observation,
          path: item.path ?? executed.path,
          nextStartLine: item.nextStartLine,
          tools: params.tools,
          grant: params.grant,
          invocationId: `${params.invocationId}_cont`,
          reason: DISCOVERY_DIG_LOOP_READ_REASON,
        });
        if (continued) {
          counters.fileReads += 1;
          counters.toolCalls += 1;
          reasonCodes.push("discovery_truncated_read_continued");
        }
      }
    }
    reasonCodes.push("discovery_model_loop_read_ok");
    return { counters, lastGaps };
  }

  if (executed.kind === "read" && executed.path) {
    counters.fileReads += 1;
    reasonCodes.push("discovery_model_loop_read_failed");
    return { counters, lastGaps };
  }

  if (executed.kind === "helper") {
    reasonCodes.push("discovery_planning_helper_ok");
    return { counters, lastGaps };
  }

  if (executed.kind === "search") {
    counters.searches += 1;
    recordDiscoverySearchHits(
      observation,
      executed.outputText,
      executed.path ?? executed.queryRef,
      "discovery_model_search",
    );
    reasonCodes.push("discovery_model_loop_search_ok");
    return { counters, lastGaps };
  }

  if (executed.kind === "list" && executed.path) {
    observation.notes = [
      ...(observation.notes ?? []),
      `listed:${executed.path}`,
    ].slice(0, 12);
    if (params.ok) {
      recordDiscoveryListing(observation, executed.path, executed.outputText);
    }
    reasonCodes.push("discovery_model_loop_list_ok");
    return { counters, lastGaps };
  }

  if (executed.kind === "precision" && params.ok) {
    recordDiscoveryPrecisionResult(
      observation,
      executed.toolId ?? "precision",
      executed.path,
      executed.outputText,
    );
    reasonCodes.push("discovery_precision_ok");
    return { counters, lastGaps };
  }

  if (executed.kind === "check") {
    recordDiscoveryDryRunCheck({
      observation,
      reasonCodes,
      command: executed.command,
      ok: params.ok,
      outputPreview: executed.outputText.slice(0, 240),
    });
    if (!params.ok) {
      lastGaps = [
        ...lastGaps.filter((gap) => !gap.startsWith("dry_run_failed:")),
        `dry_run_failed:${(executed.command ?? "check").slice(0, 80)}`,
      ].slice(0, 8);
    }
  }

  return { counters, lastGaps };
}
