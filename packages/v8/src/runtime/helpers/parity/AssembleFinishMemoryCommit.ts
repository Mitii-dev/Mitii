/**
 * Finish-time memory commit for start facade (S11-MEM).
 */

import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import type { RuntimeStartInput } from "../../contracts/input/RuntimeStartInput";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import type { VerifyFinishSketch } from "../../flow/steps/11-VerifyFinish";
import type { ToolInvocationRecord } from "../tool-journal";
import {
  commitRuntimeMemory,
  commitRuntimeMemoryAsync,
  type RuntimeMemoryCommitSketch,
} from "../memory/CommitRuntimeMemory";
import { collectCompletedPhaseEpisodes } from "../memory/CollectCompletedPhaseEpisodes";
import { finishTaskCampaign } from "../campaign/FinishTaskCampaign";
import type { TaskList } from "../../../modules/task-list";

export function finishMemoryStoreFields(
  store: { getSlice<T>(key: string): T | undefined },
  dirtyPaths?: readonly string[],
): {
  changedPaths?: readonly string[];
  phaseId?: string;
  phaseStatus?: string;
  commands?: readonly string[];
  completedPhases?: ReturnType<typeof collectCompletedPhaseEpisodes>;
  campaignComplete?: boolean;
} {
  const plan = store.getSlice<{
    verification?: { commands?: string[] };
    phases?: Array<{
      id: string;
      steps?: Array<{ verification?: string }>;
    }>;
  }>("planArtifact");
  const phaseId = store.getSlice<{ activePhaseId?: string }>("campaignState")
    ?.activePhaseId;
  const phase = plan?.phases?.find((entry) => entry.id === phaseId);
  const commands = [
    ...(phase?.steps ?? [])
      .map((step) => step.verification?.trim())
      .filter((value): value is string => Boolean(value)),
    ...(plan?.verification?.commands ?? []),
  ].slice(0, 6);
  return {
    ...(commands.length > 0 ? { commands } : {}),
    changedPaths:
      store.getSlice<string[]>("changedFiles") ??
      store.getSlice<string[]>("mutatedPaths") ??
      dirtyPaths,
    phaseId: store.getSlice<{ activePhaseId?: string }>("campaignState")
      ?.activePhaseId,
    phaseStatus: store.getSlice<string>("phaseStatus"),
    completedPhases: collectCompletedPhaseEpisodes(store),
    campaignComplete:
      finishTaskCampaign(store.getSlice<TaskList>("taskList")).complete &&
      store.getSlice<string>("phaseStatus") !== "paused" &&
      store.getSlice<string>("phaseStatus") !== "blocked",
  };
}

export async function assembleFinishMemoryCommit(input: {
  mode: "ask" | "plan" | "agent";
  finishStatus:
    | "completed"
    | "cancelled"
    | "failed"
    | "suspended"
    | "partially_completed";
  decision: RuntimeDecisionSketch;
  verify?: VerifyFinishSketch;
  deps?: RuntimeDependencies;
  start: RuntimeStartInput;
  runId: string;
  trimmedAnswer?: string;
  journal: readonly ToolInvocationRecord[];
  planObjective?: string;
  changedPaths?: readonly string[];
  phaseId?: string;
  phaseStatus?: string;
  commands?: readonly string[];
  completedPhases?: ReadonlyArray<{
    phaseId: string;
    files: readonly string[];
    outcomes: readonly string[];
    commands: readonly string[];
  }>;
  campaignComplete?: boolean;
}): Promise<RuntimeMemoryCommitSketch> {
  const hadMutations = input.journal.some(
    (row) =>
      row.status === "succeeded" &&
      (row.effectClass === "mutate" || row.effectClass === "external"),
  );
  const params = {
    mode: input.mode,
    status: input.finishStatus,
    route: input.decision.route,
    verify: input.verify
      ? {
          ranVerify: input.verify.ranVerify,
          invalidated: input.verify.invalidated,
          outcomeStatus: input.verify.outcome?.status,
          repairPass: input.verify.outcome?.repairPass,
          summary: input.verify.outcome?.summary,
        }
      : undefined,
    commitPort: input.deps?.memoryCommit,
    objective: input.planObjective,
    answerSummary: input.trimmedAnswer,
    changedPaths: input.changedPaths ?? input.start.host?.dirtyPaths,
    commands: input.commands,
    phaseId: input.phaseId,
    phaseStatus: input.phaseStatus,
    workspaceId: input.start.host?.cwd,
    workspaceRoot: input.start.host?.cwd,
    runId: input.runId,
    hadMutations,
    completedPhases: input.completedPhases,
    campaignComplete: input.campaignComplete,
  };
  const committed = input.deps?.memoryCommit
    ? await commitRuntimeMemoryAsync(params)
    : commitRuntimeMemory(params);
  if (input.deps?.memoryCommit?.pruneResidue) {
    try {
      await input.deps.memoryCommit.pruneResidue({
        workspaceId: input.start.host?.cwd,
      });
    } catch {
      // Hygiene must not fail the finished turn.
    }
  }
  return committed;
}
