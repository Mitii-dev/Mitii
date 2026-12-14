import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { CampaignState } from "../campaign/CampaignState";
import { notebookOutcomesFromStore } from "../campaign/NotebookOutcomes";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";
import { realChangedFiles } from "./BuildEpisodeMemoryContent";

export interface CompletedPhaseEpisode {
  phaseId: string;
  files: string[];
  outcomes: string[];
  commands: string[];
}

/** Structured episodes for phases that finished with real work. */
export function collectCompletedPhaseEpisodes(store: {
  getSlice: <T>(key: string) => T | undefined;
}): CompletedPhaseEpisode[] {
  const campaign = store.getSlice<CampaignState>("campaignState");
  const plan = store.getSlice<PlanArtifact>("planArtifact");
  const taskList = store.getSlice<TaskList>("taskList");
  const phaseStatus = store.getSlice<string>("phaseStatus");
  if (!campaign || !plan) return [];

  const completed = new Set(campaign.completedPhaseIds ?? []);
  const activeItems = (taskList?.items ?? []).filter(
    (item) => item.phaseId === campaign.activePhaseId,
  );
  const activeDone =
    activeItems.length > 0 &&
    activeItems.every(
      (item) => item.status === "done" || item.status === "skipped",
    );
  if (
    phaseStatus === "done" ||
    (activeDone && phaseStatus !== "paused" && phaseStatus !== "blocked")
  ) {
    completed.add(campaign.activePhaseId);
  }

  const outcomes = notebookOutcomesFromStore(store);
  const handoffs = store.getSlice<TaskHandoffNote[]>("taskHandoffs") ?? [];
  const byTask = new Map((taskList?.items ?? []).map((item) => [item.id, item]));
  const episodes: CompletedPhaseEpisode[] = [];

  for (const phaseId of completed) {
    const phase = plan.phases.find((entry) => entry.id === phaseId);
    const items = (taskList?.items ?? []).filter((item) => item.phaseId === phaseId);
    if (items.some((item) => item.status === "blocked")) continue;
    const files = [
      ...new Set(
        realChangedFiles([
          ...items.flatMap((item) =>
            item.status === "done" ? item.write ?? [] : [],
          ),
          ...handoffs.flatMap((note) => {
            const task = byTask.get(note.fromTaskId);
            return task?.phaseId === phaseId ? note.artifactsWritten : [];
          }),
        ]),
      ),
    ];
    const phaseOutcomes = (outcomes.find((entry) => entry.phaseId === phaseId)
      ?.keyOutcomes ?? [])
      .map((value) => value.trim())
      .filter((value) => value.length > 0 && !value.startsWith("blocked:"))
      .slice(0, 6);
    if (files.length === 0 && phaseOutcomes.length === 0) continue;
    const commands = (phase?.steps ?? [])
      .map((step) => step.verification?.trim())
      .filter((value): value is string => Boolean(value))
      .slice(0, 4);
    episodes.push({
      phaseId,
      files,
      outcomes: phaseOutcomes,
      commands,
    });
  }
  return episodes.slice(0, 12);
}
