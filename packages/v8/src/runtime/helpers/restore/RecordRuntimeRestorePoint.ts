import type { AgentMode } from "../../../modules/request-intake";
import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { ModelMessage } from "../../../modules/model-gateway";

import type { RestorePointWriter } from "./RestorePointWriter";
import { writeRestorePointAfterMutation } from "./WriteRestorePoint";

function checkpointIdFromOutput(output: unknown): string | undefined {
  if (!output || typeof output !== "object") return undefined;
  const value = (output as { checkpointId?: unknown }).checkpointId;
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function changedFilesFromOutput(output: unknown): string[] {
  if (!output || typeof output !== "object") return [];
  const value = (output as { changedFiles?: unknown }).changedFiles;
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

/** Record a restore point after a successful runtime mutation. */
export async function recordRuntimeRestorePoint(params: {
  writer?: RestorePointWriter;
  runId: string;
  mode?: "ask" | "plan" | "agent";
  output: unknown;
  messages: readonly { role: string; content: string; toolCallId?: string; toolCalls?: readonly unknown[] }[];
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
}): Promise<void> {
  if (!params.writer) return;
  const mutationCheckpointId = checkpointIdFromOutput(params.output);
  if (!mutationCheckpointId || mutationCheckpointId === "dry_run") return;

  const prior = params.store.getSlice<string[]>("mutationCheckpointIds") ?? [];
  const mutationCheckpointIds = prior.includes(mutationCheckpointId)
    ? prior
    : [...prior, mutationCheckpointId];
  params.store.setSlice("mutationCheckpointIds", mutationCheckpointIds);

  const changedFiles = [
    ...new Set([
      ...(params.store.getSlice<string[]>("changedFiles") ?? []),
      ...changedFilesFromOutput(params.output),
    ]),
  ];

  const mode: AgentMode =
    params.mode === "ask" || params.mode === "plan" || params.mode === "agent"
      ? params.mode
      : "agent";

  await writeRestorePointAfterMutation(params.writer, {
    runId: params.runId,
    requestId: params.store.getSlice<string>("requestId") ?? params.runId,
    interactionMode: mode,
    mutationCheckpointId,
    mutationCheckpointIds,
    messages: params.messages as unknown as readonly ModelMessage[],
    changedFiles,
    plan: params.store.getSlice<PlanArtifact>("planArtifact"),
    taskList: params.store.getSlice<TaskList>("taskList"),
    completedPlanStepIds: params.store.getSlice<string[]>("completedPlanStepIds"),
  });
}
