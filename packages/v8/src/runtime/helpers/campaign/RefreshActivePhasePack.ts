import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import { formatTaskListForBriefcase } from "../task/FormatTaskListForBriefcase";
import { getPhase, serializePlanExecutionPack } from "./GetPhase";
import { notebookOutcomesFromStore } from "./NotebookOutcomes";
import type { CampaignState } from "./CampaignState";
import type { PhaseAllocationState } from "./PhaseAllocation";

type PhasePackStore = {
  getSlice: <T>(key: string) => T | undefined;
};

function livePhaseId(store: PhasePackStore): string {
  const active = store
    .getSlice<TaskList>("taskList")
    ?.items.find((item) => item.status === "active");
  return (
    active?.phaseId ??
    store.getSlice<CampaignState>("campaignState")?.activePhaseId ??
    ""
  );
}

/** Re-pack the active phase when execute advances past the phase already in the prompt. */
export function refreshActivePhasePack(input: {
  store: PhasePackStore;
  packedPhaseId: string;
  savedPlanPath?: string;
}): { phaseId: string; content: string } | undefined {
  const phaseId = livePhaseId(input.store);
  if (!phaseId || phaseId === input.packedPhaseId) return undefined;
  const plan = input.store.getSlice<PlanArtifact>("planArtifact");
  if (!plan) return undefined;
  const pack = getPhase({
    plan,
    campaign: input.store.getSlice<CampaignState>("campaignState"),
    n: phaseId,
    completedOutcomes: notebookOutcomesFromStore(input.store),
  });
  if (!pack) return undefined;
  const brief = formatTaskListForBriefcase(
    input.store.getSlice<TaskList>("taskList"),
    {
      allocation: input.store.getSlice<PhaseAllocationState>("phaseAllocation"),
    },
  );
  return {
    phaseId,
    content: [
      serializePlanExecutionPack(pack, input.savedPlanPath),
      brief.promptBlock,
      "Continue the active phase now.",
    ]
      .filter((part): part is string => Boolean(part))
      .join("\n\n"),
  };
}

export function currentPackedPhaseId(store: PhasePackStore): string {
  return livePhaseId(store);
}
