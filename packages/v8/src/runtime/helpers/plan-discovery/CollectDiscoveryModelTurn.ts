/**
 * One discovery model turn: gather assistant text + tool calls from LlmPort.
 */

import {
  modelEventSchema,
  type LlmPort,
  type ModelMessage,
  type ModelRequest,
  type ModelToolCall,
  type ModelToolDefinition,
} from "../../../modules/model-gateway";

export type DiscoveryModelTurnResult = {
  content: string;
  toolCalls: ModelToolCall[];
  finishReason?: string;
};

export async function collectDiscoveryModelTurn(params: {
  llm: LlmPort;
  messages: readonly ModelMessage[];
  tools: readonly ModelToolDefinition[];
  toolChoice?: "auto" | "required" | "none";
  maximumOutputTokens?: number;
}): Promise<DiscoveryModelTurnResult> {
  const request = {
    messages: [...params.messages],
    tools: [...params.tools],
    temperature: 0,
    maximumOutputTokens: params.maximumOutputTokens ?? 1_200,
    stream: false,
    toolChoice:
      params.toolChoice ?? (params.tools.length > 0 ? "auto" : "none"),
    reasoning: {
      enabled: false,
      effort: "low" as const,
      includeInResponse: false,
    },
  } as ModelRequest;

  let content = "";
  let finishReason: string | undefined;
  const byIndex = new Map<
    number,
    { id: string; name: string; arguments: string }
  >();

  for await (const raw of params.llm.complete(request)) {
    const event = modelEventSchema.parse(raw);
    if (event.type === "content_delta") {
      content += event.content;
    }
    if (event.type === "tool_call_delta") {
      for (const delta of event.toolCalls) {
        const existing = byIndex.get(delta.index) ?? {
          id: delta.id ?? `discovery_call_${delta.index}`,
          name: delta.name ?? "",
          arguments: "",
        };
        if (delta.id) existing.id = delta.id;
        if (delta.name) existing.name = delta.name;
        if (typeof delta.arguments === "string") {
          existing.arguments += delta.arguments;
        }
        byIndex.set(delta.index, existing);
      }
    }
    if (event.type === "completed") {
      finishReason = event.finishReason;
    }
    if (event.type === "failed" || event.type === "cancelled") {
      throw new Error(event.error.message);
    }
  }

  const toolCalls: ModelToolCall[] = [...byIndex.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, call]) => ({
      id: call.id,
      name: call.name,
      arguments: call.arguments || "{}",
    }))
    .filter((call) => call.name.length > 0);

  return { content: content.trim(), toolCalls, finishReason };
}
