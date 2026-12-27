/**
 * Force a no-tools synthesis turn when the loop ends with tool results but no prose.
 */

import {
  mergeRuntimeModelUsage,
  pushRuntimeModelStreamEvent,
  pushRuntimeModelTurnEvent,
} from "../events/PushRuntimeModelEvents";
import type { RuntimeEventSink } from "../events/RuntimeEventChannel";
import type {
  RuntimeModelMessage,
  RuntimeModelPort,
  RuntimeModelUsage,
} from "../../ports/RuntimeModelPort";

export type ForceTurnLoopFinalAnswerInput = {
  model: RuntimeModelPort;
  messages: RuntimeModelMessage[];
  systemPrefix: string | undefined;
  writeCapable: boolean;
  runId: string;
  loopIterations: number;
  usageTotals: RuntimeModelUsage;
  reasonCodes: string[];
  abortSignal: AbortSignal | undefined;
  sink: RuntimeEventSink | undefined;
};

export type ForceTurnLoopFinalAnswerResult = {
  assistantText: string;
  modelCallCountDelta: number;
  loopIterations: number;
  usageTotals: RuntimeModelUsage;
  liveModelEvents: boolean;
  liveContentDeltas: boolean;
};

export async function forceTurnLoopFinalAnswer(
  input: ForceTurnLoopFinalAnswerInput,
): Promise<ForceTurnLoopFinalAnswerResult> {
  const synthPrompt = input.writeCapable
    ? "A write was required but no patch was applied. Briefly explain what blocked the edit and the exact next tool call you would make."
    : "Stop calling tools. Using only the tool results already in this conversation, write a complete answer to the original user request now.";

  let liveModelEvents = false;
  let liveContentDeltas = false;
  let usageTotals = input.usageTotals;
  const reasonCodes = input.reasonCodes;

  const synth = await input.model.complete(
    {
      messages: [
        ...input.messages,
        {
          role: "user",
          content: synthPrompt,
        },
      ],
      tools: [],
      systemPrefix: input.systemPrefix,
    },
    {
      abortSignal: input.abortSignal,
      onEvent: (event) => {
        if (!input.sink) return;
        if (event.type === "content_delta" || event.type === "reasoning_delta") {
          liveContentDeltas = true;
        }
        liveModelEvents = true;
        pushRuntimeModelStreamEvent(input.sink, {
          runId: input.runId,
          event,
        });
      },
    },
  );

  usageTotals = mergeRuntimeModelUsage(usageTotals, synth.usage);
  const assistantText = synth.text;
  const loopIterations = input.loopIterations + 1;
  reasonCodes.push(
    input.writeCapable
      ? "turn_loop_forced_final_answer_after_mutation_nudge"
      : "turn_loop_forced_final_answer",
    ...synth.reasonCodes,
  );
  if (input.sink) {
    liveModelEvents = true;
    pushRuntimeModelTurnEvent(input.sink, {
      runId: input.runId,
      turnIndex: loopIterations - 1,
      messageCount: input.messages.length + 1,
      usage: synth.usage,
      finishReason: synth.finishReason ?? "stop",
    });
  }
  if (!assistantText.trim()) {
    reasonCodes.push("runtime_model_empty_answer");
  }

  return {
    assistantText,
    modelCallCountDelta: 1,
    loopIterations,
    usageTotals,
    liveModelEvents,
    liveContentDeltas,
  };
}
