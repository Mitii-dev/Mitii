import { CharacterTokenEstimator } from "../../../modules/prompt-construction";
import type { ModelMessage } from "../../../modules/model-gateway";
import { classifyLeadingCommand } from "../../../modules/request-intake";
import {
  WINDOW_BUDGET_SCHEMA_VERSION,
  deriveWindowPolicy,
} from "../../../modules/window-budget";

import {
  runtimeRunResultSchema,
  type RuntimeRunResult,
} from "../../contracts/output/RuntimeRunResult";
import type { RuntimeStartInput } from "../../contracts/input/RuntimeStartInput";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import { dialogueContinuityStoreKey } from "../continuity/DialogueContinuityKey";
import type { SelectedMemoryFact } from "../memory/SelectedMemoryFacts";
import { compactModelLoopMessages } from "../compaction";
import { handleMetaCommand } from "./HandleMetaCommand";

function conversationFromStart(
  start: RuntimeStartInput,
): ModelMessage[] {
  return (start.conversation ?? []).map((message) => ({
    role: message.role,
    content: message.content,
  }));
}

async function loadSelectedMemoryFacts(
  deps: RuntimeDependencies | undefined,
  sessionId: string | undefined,
): Promise<SelectedMemoryFact[] | undefined> {
  const id = sessionId?.trim();
  if (!deps?.sessionStore || !id) return undefined;
  const carry = await deps.sessionStore.load(dialogueContinuityStoreKey(id));
  return carry?.selectedMemoryFacts;
}

/** Short-circuit intake meta commands before the agent path. */
export async function dispatchStartMetaCommand(params: {
  start: RuntimeStartInput;
  mode?: "ask" | "plan" | "agent";
  runId?: string;
  deps?: RuntimeDependencies;
}): Promise<RuntimeRunResult | undefined> {
  const classified = classifyLeadingCommand(params.start.message.trim());
  if (classified.kind !== "meta" || classified.entersAgentTurn) {
    return undefined;
  }

  const windowPolicy =
    typeof params.start.contextWindowTokens === "number" &&
    params.start.contextWindowTokens > 0
      ? deriveWindowPolicy({
          schemaVersion: WINDOW_BUDGET_SCHEMA_VERSION,
          contextWindowTokens: params.start.contextWindowTokens,
          mode: params.mode ?? "agent",
        })
      : undefined;
  const memoryFacts = await loadSelectedMemoryFacts(
    params.deps,
    params.start.sessionId,
  );
  const handled = handleMetaCommand({
    meta: classified.metaCommand,
    conversation: conversationFromStart(params.start),
    estimator: new CharacterTokenEstimator(),
    windowPolicy,
    sessionId: params.start.sessionId,
    compactMessages: compactModelLoopMessages,
    ...(memoryFacts && memoryFacts.length > 0 ? { memoryFacts } : {}),
  });

  return runtimeRunResultSchema.parse({
    schemaVersion: 1,
    runId: params.runId ?? params.start.runId ?? `run_${Date.now()}`,
    status: handled.status === "cancelled" ? "cancelled" : "completed",
    answer: handled.answer,
    reasonCodes: [...handled.reasonCodes],
    sessionControl: {
      command: handled.command,
      lifecycle: handled.lifecycle,
      answer: handled.answer,
      ...(handled.sessionAction ? { sessionAction: handled.sessionAction } : {}),
      ...(handled.compactedConversation
        ? { compactedConversation: [...handled.compactedConversation] }
        : {}),
      ...(handled.compactStats
        ? {
            compactStats: {
              beforeMessages: handled.compactStats.beforeMessages,
              afterMessages: handled.compactStats.afterMessages,
              omittedTokens: handled.compactStats.omittedTokens,
              pressure: handled.compactStats.pressure,
              stagesApplied: [...handled.compactStats.stagesApplied],
            },
          }
        : {}),
    },
  });
}
