import {
  modelMessageSchema,
  MODEL_GATEWAY_LIMITS,
  type ModelMessage,
} from "../../../modules/model-gateway";
import { planArtifactSchema, type PlanArtifact } from "../../../modules/planning";
import type { AgentMode } from "../../../modules/request-intake";
import { taskListSchema, type TaskList } from "../../../modules/task-list";

import type { RestorePoint } from "../../contracts/host/output/RestorePoint";
import type { AgentEngineRunCheckpointStorePort } from "../../adapters/checkpoint/RunCheckpoint";
import type { AgentEngineToolRuntimePort } from "../../contracts/host/ports/AgentEnginePorts";

export interface WriteRestorePointDeps {
  checkpointStore?: AgentEngineRunCheckpointStorePort;
  tools?: Pick<AgentEngineToolRuntimePort, "getMutationCheckpoint">;
  nextId?: (prefix: string) => string;
  now?: () => string;
}

/**
 * Persist a RestorePoint after a successful mutating tool.
 * No-ops when checkpoint store or live mutation snapshot is unavailable.
 */
export async function writeRestorePointAfterMutation(
  deps: WriteRestorePointDeps,
  params: {
    runId: string;
    requestId: string;
    interactionMode: AgentMode;
    mutationCheckpointId: string;
    mutationCheckpointIds: readonly string[];
    messages: readonly ModelMessage[];
    toolCacheEntries?: RestorePoint["toolCacheEntries"];
    changedFiles: readonly string[];
    plan?: PlanArtifact;
    taskList?: TaskList;
    completedPlanStepIds?: readonly string[];
  },
): Promise<RestorePoint | undefined> {
  const store = deps.checkpointStore;
  const tools = deps.tools;
  if (!store?.saveRestorePoint || !tools?.getMutationCheckpoint) {
    return undefined;
  }

  const live = tools.getMutationCheckpoint(params.mutationCheckpointId);
  if (!live) {
    return undefined;
  }

  const files = live.files.map((file) => {
    if (file.kind === "existing") {
      return {
        relativePath: file.relativePath,
        kind: "existing" as const,
        content: file.content ?? "",
      };
    }
    return {
      relativePath: file.relativePath,
      kind: file.kind,
    };
  });

  const restorePointId =
    deps.nextId?.("rp") ??
    `rp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const changedFiles = params.changedFiles.filter((path) => path.trim().length > 0);
  const mutationCheckpointIds = [
    ...params.mutationCheckpointIds.filter((id) => id.trim().length > 0),
  ];
  if (!mutationCheckpointIds.includes(live.checkpointId)) {
    mutationCheckpointIds.push(live.checkpointId);
  }

  const point: RestorePoint = {
    schemaVersion: 1,
    restorePointId,
    runId: params.runId,
    requestId: params.requestId,
    createdAt: deps.now?.() ?? new Date().toISOString(),
    interactionMode: params.interactionMode,
    mutationSnapshot: {
      checkpointId: live.checkpointId,
      workspaceRoot: live.workspaceRoot,
      files,
      createdAt: live.createdAt,
    },
    mutationCheckpointIds,
    messages: sanitizeRestoreMessages(params.messages),
    toolCacheEntries: params.toolCacheEntries ?? [],
    changedFiles,
    ...optionalPlan(params.plan),
    ...optionalTaskList(params.taskList),
    ...(params.completedPlanStepIds
      ? {
          completedPlanStepIds: params.completedPlanStepIds.filter(
            (id) => id.trim().length > 0,
          ),
        }
      : {}),
  };

  await store.saveRestorePoint(point);
  return point;
}

function sanitizeRestoreMessages(
  messages: readonly ModelMessage[],
): RestorePoint["messages"] {
  const max = MODEL_GATEWAY_LIMITS.MAXIMUM_MESSAGE_CHARACTERS;
  const out: RestorePoint["messages"] = [];
  for (const message of messages) {
    const role = message.role;
    if (
      role !== "system" &&
      role !== "user" &&
      role !== "assistant" &&
      role !== "tool"
    ) {
      continue;
    }
    const content =
      typeof message.content === "string"
        ? message.content.slice(0, max)
        : "";
    const candidate: Record<string, unknown> = { role, content };
    if (typeof message.toolCallId === "string" && message.toolCallId.trim()) {
      candidate.toolCallId = message.toolCallId.trim();
    }
    if (Array.isArray(message.toolCalls) && message.toolCalls.length > 0) {
      const toolCalls = message.toolCalls
        .map((call) => mapToolCall(call))
        .filter((call): call is NonNullable<typeof call> => call !== undefined);
      if (toolCalls.length > 0) candidate.toolCalls = toolCalls;
    }
    const parsed = modelMessageSchema.safeParse(candidate);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

function mapToolCall(call: unknown):
  | { id: string; name: string; arguments: string }
  | undefined {
  if (!call || typeof call !== "object") return undefined;
  const record = call as Record<string, unknown>;
  const id =
    typeof record.id === "string" && record.id.trim()
      ? record.id.trim()
      : typeof record.callId === "string" && record.callId.trim()
        ? record.callId.trim()
        : undefined;
  const name =
    typeof record.name === "string" && record.name.trim()
      ? record.name.trim()
      : typeof record.toolId === "string" && record.toolId.trim()
        ? record.toolId.trim()
        : undefined;
  if (!id || !name) return undefined;
  const args =
    typeof record.arguments === "string"
      ? record.arguments
      : JSON.stringify(record.args ?? record.arguments ?? {});
  return { id, name, arguments: args };
}

function optionalPlan(plan: PlanArtifact | undefined): { plan?: PlanArtifact } {
  if (!plan) return {};
  const parsed = planArtifactSchema.safeParse(plan);
  return parsed.success ? { plan: parsed.data } : {};
}

function optionalTaskList(
  taskList: TaskList | undefined,
): { taskList?: TaskList } {
  if (!taskList) return {};
  const parsed = taskListSchema.safeParse(taskList);
  return parsed.success ? { taskList: parsed.data } : {};
}
