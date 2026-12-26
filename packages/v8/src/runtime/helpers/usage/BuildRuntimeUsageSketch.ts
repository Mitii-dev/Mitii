import type { TurnLoopSketch } from "../../flow/steps/10-TurnLoop";
import type { PlanPipelineSketch } from "../../flow/steps/7-PlanPipeline";
import type { ToolInvocationRecord } from "../../helpers/tool-journal";
import type { RuntimeModelUsage } from "../../ports/RuntimeModelPort";

/** Optional planning/discovery LLM usage (outside the turn loop). */
export type PlanningUsageSketch = {
  modelCalls: number;
  usage?: RuntimeModelUsage;
};

/** Derive usage + tool sketches from the turn-loop slice for RuntimeRunResult. */
export function buildRuntimeUsageSketch(
  turnLoop: TurnLoopSketch | undefined,
  planPipeline?: PlanPipelineSketch,
  planningUsage?: PlanningUsageSketch,
): {
  usage: {
    modelCalls: number;
    toolCalls: number;
    loopIterations: number;
    heartbeats: number;
    inputTokens?: number;
    outputTokens?: number;
    cacheHitTokens?: number;
    cacheMissTokens?: number;
  };
  toolInvocations: Array<{
    invocationId: string;
    toolId: string;
    status: "succeeded" | "failed" | "pending";
    summary?: string;
    reasonCode?: string;
    outputPreview?: string;
    outputExcerpt?: string;
    exitCode?: number;
  }>;
} {
  const journal: ToolInvocationRecord[] = turnLoop?.journal ?? [];
  const summaries = new Map(
    (turnLoop?.toolSummaries ?? []).map((row) => [row.invocationId, row]),
  );
  const toolInvocations = journal.map((row) => {
    const meta = summaries.get(row.invocationId);
    return {
      invocationId: row.invocationId,
      toolId: row.toolId,
      status: mapToolStatus(row.status),
      ...(meta?.summary ? { summary: meta.summary } : {}),
      ...(meta?.reasonCode ? { reasonCode: meta.reasonCode } : {}),
      ...(meta?.outputPreview ? { outputPreview: meta.outputPreview } : {}),
      ...(meta?.outputExcerpt ? { outputExcerpt: meta.outputExcerpt } : {}),
      ...(typeof meta?.exitCode === "number" ? { exitCode: meta.exitCode } : {}),
    };
  });

  const usedModel =
    (turnLoop?.modelCallCount ?? 0) > 0 ||
    (turnLoop?.reasonCodes.some(
      (code) =>
        code.includes("runtime_model") || code.includes("scripted"),
    ) ??
      false);

  const turnModelCalls =
    typeof turnLoop?.modelCallCount === "number"
      ? turnLoop.modelCallCount
      : usedModel
        ? 1
        : 0;
  const discoveryModelTurns = planPipeline?.discovery?.modelTurns ?? 0;
  const discoveryToolCalls = planPipeline?.discovery?.toolCalls ?? 0;
  const planningCalls = planningUsage?.modelCalls ?? 0;
  // Prefer instrumented planning call count when present; else discovery turns.
  const modelCalls =
    turnModelCalls +
    (planningCalls > 0 ? planningCalls : discoveryModelTurns);

  const loopIterations =
    typeof turnLoop?.loopIterations === "number"
      ? turnLoop.loopIterations
      : turnLoop
        ? 1
        : 0;

  const totals = mergeUsageTotals(
    turnLoop?.usageTotals,
    planningUsage?.usage,
  );

  return {
    usage: {
      modelCalls,
      toolCalls: toolInvocations.length + discoveryToolCalls,
      loopIterations,
      heartbeats: turnLoop?.heartbeats ?? 0,
      ...(typeof totals?.inputTokens === "number"
        ? { inputTokens: totals.inputTokens }
        : {}),
      ...(typeof totals?.outputTokens === "number"
        ? { outputTokens: totals.outputTokens }
        : {}),
      ...(typeof totals?.cacheHitTokens === "number"
        ? { cacheHitTokens: totals.cacheHitTokens }
        : {}),
      ...(typeof totals?.cacheMissTokens === "number"
        ? { cacheMissTokens: totals.cacheMissTokens }
        : {}),
    },
    toolInvocations,
  };
}

function mergeUsageTotals(
  turn?: RuntimeModelUsage,
  planning?: RuntimeModelUsage,
): RuntimeModelUsage | undefined {
  if (!turn && !planning) return undefined;
  return {
    inputTokens: sumOpt(turn?.inputTokens, planning?.inputTokens),
    outputTokens: sumOpt(turn?.outputTokens, planning?.outputTokens),
    cacheHitTokens: sumOpt(turn?.cacheHitTokens, planning?.cacheHitTokens),
    cacheMissTokens: sumOpt(turn?.cacheMissTokens, planning?.cacheMissTokens),
  };
}

function sumOpt(
  left: number | undefined,
  right: number | undefined,
): number | undefined {
  if (left == null && right == null) return undefined;
  return (left ?? 0) + (right ?? 0);
}

function mapToolStatus(
  status: ToolInvocationRecord["status"],
): "succeeded" | "failed" | "pending" {
  if (status === "succeeded") return "succeeded";
  if (status === "failed" || status === "cancelled") return "failed";
  return "pending";
}
