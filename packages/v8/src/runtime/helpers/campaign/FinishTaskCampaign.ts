import type { PlanArtifact } from "../../../modules/planning";
import {
  resolveActivePlanPhaseId,
  type TaskList,
} from "../../../modules/task-list";

export interface FinishTaskCampaignResult {
  complete: boolean;
  blocked: boolean;
  reasonCode: string;
}

/** Campaign finish requires every required task terminal and no blocked work. */
export function finishTaskCampaign(
  taskList: TaskList | undefined,
): FinishTaskCampaignResult {
  if (!taskList?.items.length) {
    return { complete: false, blocked: false, reasonCode: "campaign_finish_empty" };
  }
  if (taskList.items.some((item) => item.status === "blocked")) {
    return { complete: false, blocked: true, reasonCode: "campaign_finish_blocked" };
  }
  const open = taskList.items.some(
    (item) => item.status === "pending" || item.status === "active",
  );
  if (open) {
    return { complete: false, blocked: false, reasonCode: "campaign_finish_open" };
  }
  return { complete: true, blocked: false, reasonCode: "campaign_finish_complete" };
}

/** Blocked work stays incomplete. Allocation pause stays suspended. Open required work stays partial. */
export function planCampaignWorkRemains(input: {
  plan?: PlanArtifact;
  taskList?: TaskList;
  completedStepIds?: readonly string[];
}): boolean {
  if (!input.plan?.phases.length) return false;
  const done = new Set(
    [
      ...(input.completedStepIds ?? []),
      ...(input.taskList?.items ?? [])
        .filter((item) => item.status === "done" || item.status === "skipped")
        .map((item) => item.sourceRef?.trim() || item.id),
    ].filter((id) => id.length > 0),
  );
  return Boolean(
    resolveActivePlanPhaseId(input.plan, { completedStepIds: [...done] }),
  );
}

export function resolveCampaignFinishStatus(input: {
  cancelling: boolean;
  suspendContinue: boolean;
  blockedRunner: boolean;
  taskList?: TaskList;
  phaseStatus?: string;
  plan?: PlanArtifact;
  completedStepIds?: readonly string[];
}): "completed" | "cancelled" | "failed" | "suspended" | "partially_completed" {
  if (input.cancelling) return "cancelled";
  if (input.suspendContinue || input.phaseStatus === "paused") return "suspended";
  if (input.blockedRunner) return "failed";
  if (finishTaskCampaign(input.taskList).blocked) return "suspended";
  if (finishTaskCampaign(input.taskList).reasonCode === "campaign_finish_open") {
    return "partially_completed";
  }
  if (
    planCampaignWorkRemains({
      plan: input.plan,
      taskList: input.taskList,
      completedStepIds: input.completedStepIds,
    })
  ) {
    return "partially_completed";
  }
  return "completed";
}

export function formatCampaignEnding(input: {
  status: string;
  phaseStatus?: string;
  phaseName?: string;
  blocked?: boolean;
  blockedTitle?: string;
  blockedDetail?: string;
  complete?: boolean;
  changedFiles?: readonly string[];
  verifyNote?: string;
  remainingTitles?: readonly string[];
}): string | undefined {
  if (input.phaseStatus === "paused") {
    const name = input.phaseName?.trim() || "current phase";
    return `${name} is paused. Continue resumes this phase.`;
  }
  if (input.blocked) {
    const what = input.blockedTitle?.trim() || "This phase";
    const detail = input.blockedDetail?.trim();
    return detail
      ? `${what} is blocked: ${detail}. Resolve that blocker, then continue this phase.`
      : `${what} is blocked. Resolve the blocker, then continue this phase.`;
  }
  if (input.status === "partially_completed") {
    const remaining = (input.remainingTitles ?? [])
      .map((title) => title.trim())
      .filter(Boolean)
      .slice(0, 4);
    return remaining.length > 0
      ? `Still open: ${remaining.join("; ")}.`
      : "Campaign work is still open.";
  }
  if (input.status === "completed" && input.complete) {
    const files = (input.changedFiles ?? [])
      .map((path) => path.trim())
      .filter((path) => path.length > 0 && !path.startsWith(".mitii"));
    const changed =
      files.length > 0
        ? `Changed ${files.slice(0, 8).join(", ")}.`
        : "Campaign complete.";
    const verified = input.verifyNote?.trim()
      ? ` Verified: ${input.verifyNote.trim()}.`
      : " Verification recorded from the run evidence.";
    return `${changed}${verified}`;
  }
  return undefined;
}

/** Append the campaign ending that matches the finish state. */
export function appendCampaignEnding(
  answer: string | undefined,
  input: Parameters<typeof formatCampaignEnding>[0],
): string | undefined {
  const ending = formatCampaignEnding(input);
  return ending ? `${answer ?? ""}\n\n${ending}`.trim() : answer;
}
