import { CharacterTokenEstimator } from "../../../modules/prompt-construction";
import type { ModelMessage } from "../../../modules/model-gateway";
import type { WindowPolicyCompaction } from "../../../modules/window-budget";

import type { RuntimeModelMessage } from "../../ports/RuntimeModelPort";
import type { SelectedMemoryFact } from "../memory/SelectedMemoryFacts";
import { compactModelLoopMessagesFromWindowPolicy } from "./CompactModelLoopMessagesFromWindowPolicy";
import type { CompactionLadderStage } from "./CompactionResult";
import type { ModelLoopCompactionPressure } from "./CompactionThresholds";

function toModelMessage(message: RuntimeModelMessage): ModelMessage {
  return {
    role: message.role,
    content: message.content,
    ...(message.toolCallId ? { toolCallId: message.toolCallId } : {}),
    ...(message.toolCalls
      ? {
          toolCalls: message.toolCalls.map((call) => ({
            id: call.callId,
            name: call.toolId,
            arguments:
              typeof call.args === "string"
                ? call.args
                : JSON.stringify(call.args ?? {}),
          })),
        }
      : {}),
  };
}

function fromModelMessage(message: ModelMessage): RuntimeModelMessage {
  return {
    role: message.role,
    content: message.content,
    ...(message.toolCallId ? { toolCallId: message.toolCallId } : {}),
    ...(message.toolCalls
      ? {
          toolCalls: message.toolCalls.map((call) => ({
            callId: call.id,
            toolId: call.name,
            args: call.arguments,
          })),
        }
      : {}),
  };
}

/** Compact the live loop and reinject the memory slice already selected. */
export function compactTurnLoopMessages(params: {
  messages: readonly RuntimeModelMessage[];
  windowPolicy?: {
    contextWindowTokens?: number;
    loopInputBudgetTokens?: number;
    compaction?: WindowPolicyCompaction;
  };
  memoryFacts?: readonly SelectedMemoryFact[];
}): {
  messages: RuntimeModelMessage[];
  compacted: boolean;
  pressure?: ModelLoopCompactionPressure;
  stagesApplied: CompactionLadderStage[];
} {
  const compaction = params.windowPolicy?.compaction;
  if (!compaction || params.messages.length === 0) {
    return { messages: [...params.messages], compacted: false, stagesApplied: [] };
  }
  const result = compactModelLoopMessagesFromWindowPolicy({
    messages: params.messages.map(toModelMessage),
    estimator: new CharacterTokenEstimator(),
    budgetTokens:
      params.windowPolicy?.loopInputBudgetTokens ??
      params.windowPolicy?.contextWindowTokens ??
      32_000,
    compaction,
    ...(params.memoryFacts && params.memoryFacts.length > 0
      ? { memoryFacts: params.memoryFacts }
      : {}),
  });
  return {
    messages: result.messages.map(fromModelMessage),
    compacted: result.compacted,
    pressure: result.pressure,
    stagesApplied: [...result.stagesApplied],
  };
}
