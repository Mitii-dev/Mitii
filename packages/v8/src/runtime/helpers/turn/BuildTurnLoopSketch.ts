import { countTurnHeartbeats } from "../heartbeat/CountTurnHeartbeats";
import type { ToolInvocationRecord } from "../tool-journal";
import type { TurnLoopSketch } from "../../flow/steps/10-TurnLoop";
import type { RuntimeModelUsage } from "../../ports/RuntimeModelPort";

export function buildTurnLoopSketch(input: {
  packedTools: string[];
  softRails: TurnLoopSketch["softRails"];
  journal: ToolInvocationRecord[];
  denials: string[];
  reasonCodes: string[];
  loopStartedAtMs: number;
  heartbeatIntervalMs?: number;
  modelCallCount: number;
  loopIterations: number;
  usageTotals: RuntimeModelUsage;
  liveModelEvents: boolean;
  liveContentDeltas: boolean;
  liveToolEvents: boolean;
  toolSummaries: NonNullable<TurnLoopSketch["toolSummaries"]>;
  gate: TurnLoopSketch["gate"];
  maxTurns: number;
}): TurnLoopSketch {
  return {
    cancelled: false,
    packedTools: input.packedTools,
    softRails: input.softRails,
    journal: input.journal,
    denials: input.denials,
    heartbeats: countTurnHeartbeats({
      startedAtMs: input.loopStartedAtMs,
      nowMs: Date.now(),
      intervalMs: input.heartbeatIntervalMs,
    }),
    modelCallCount: input.modelCallCount,
    loopIterations: input.loopIterations,
    usageTotals: input.usageTotals,
    liveModelEvents: input.liveModelEvents,
    liveContentDeltas: input.liveContentDeltas,
    liveToolEvents: input.liveToolEvents,
    ...(input.toolSummaries.length > 0 ? { toolSummaries: input.toolSummaries } : {}),
    reasonCodes: [
      ...input.reasonCodes,
      ...input.denials.map((d) => `deny_${d}`),
      "turn_loop_hub_gates",
      `turn_loop_max_${input.maxTurns}`,
      `turn_loop_model_calls_${input.modelCallCount}`,
    ],
    gate: input.gate,
  };
}
