/**
 * Load host-carried campaign checklist into the store before decide/plan.
 */

import type { PlanArtifact } from "../../../modules/planning";
import {
  commandLineSatisfies,
  isEnvironmentLimitedRow,
  type TaskList,
} from "../../../modules/task-list";
import type { RuntimeStartInput } from "../../contracts/input/RuntimeStartInput";
import { collectDeclaredVerifyCommands } from "./ScoreFinishVerifyEvidence";
import { isVerifyRepairDesk, REPAIR_FIX_ID } from "./SealVerifyRepairDesk";
import { shouldCarryCampaignDesk } from "./ShouldCarryCampaignDesk";

function isExecutionChecklist(list: TaskList | undefined): boolean {
  if (!list?.items?.length) return false;
  if (list.purpose === "discovery" || list.source === "discovery") {
    return false;
  }
  return true;
}

/**
 * True when the checklist still has work the host can Continue into.
 * Environment-limited rows are terminal: retrying cannot change this machine.
 */
export function hasOpenExecutionChecklist(
  list: TaskList | undefined,
): boolean {
  if (!isExecutionChecklist(list)) return false;
  return list!.items.some(
    (item) =>
      item.status === "pending" ||
      item.status === "active" ||
      (item.status === "blocked" && !isEnvironmentLimitedRow(item)),
  );
}

/**
 * A blocker recorded by `record_phase_outcome` ends that run only. When the
 * user continues, the blocked phase is the active one again. Environment-limited
 * rows stay blocked; Continue moves on to the next pending row instead.
 */
function reopenBlockedPhase(
  list: TaskList | undefined,
): { list: TaskList; reasonCode: string } | undefined {
  if (!list || list.items.some((item) => item.status === "active")) return undefined;
  const blocked = list.items.find(
    (item) => item.status === "blocked" && !isEnvironmentLimitedRow(item),
  );
  const next =
    blocked ??
    (list.items.some(isEnvironmentLimitedRow)
      ? list.items.find((item) => item.status === "pending")
      : undefined);
  if (!next) return undefined;
  return {
    list: {
      ...list,
      items: list.items.map((item) =>
        item.id === next.id ? { ...item, status: "active" as const } : item,
      ),
    },
    reasonCode: blocked
      ? "desk_blocked_phase_reopened"
      : "desk_environment_limited_phase_skipped",
  };
}

/**
 * Prefer host taskList over empty store; never clobber a richer live list.
 * Non-Continue turns drop a sticky campaign desk so leftover CTAs cannot
 * hijack a new work unit.
 */
export function hydrateStartTaskList(input: {
  store: {
    getSlice: <T>(key: string) => T | undefined;
    setSlice: (key: string, value: unknown) => void;
  };
  start: RuntimeStartInput;
}): { hydrated: boolean; reasonCodes: string[] } {
  const reasonCodes: string[] = [];
  // Fresh run: this-turn advance stamp must not leak across turns.
  input.store.setSlice("campaignAdvancedThisTurn", []);
  if (input.start.savedPlanPath?.trim()) {
    input.store.setSlice("savedPlanPath", input.start.savedPlanPath.trim());
  }

  const storeDesk = input.store.getSlice<TaskList>("taskList");
  const carry = shouldCarryCampaignDesk({
    message: input.start.message ?? "",
    turnKind: input.start.turnKind,
    taskList: input.start.taskList ?? storeDesk,
  });
  // Checkpoint resume already hydrated the live desk. Continue must keep it
  // even when the message is still the original ask.
  const keepHydratedDesk =
    input.start.turnKind === "continue" &&
    hasOpenExecutionChecklist(storeDesk);
  if (
    (carry.carry || keepHydratedDesk) &&
    input.start.approvedPlan &&
    !input.store.getSlice("planArtifact")
  ) {
    input.store.setSlice("planArtifact", input.start.approvedPlan);
    reasonCodes.push("plan_hydrated_from_start");
  }
  if (!carry.carry && !keepHydratedDesk) {
    const leftover = (input.start.taskList?.items ?? []).flatMap((item) => [
      ...(item.write ?? []),
      ...(item.likelyModify ?? []),
      ...(item.mustRead ?? []),
      ...(item.affected ?? []),
    ]);
    input.store.setSlice("leftoverCampaignPaths", [...new Set(leftover)]);
    input.store.setSlice("taskList", undefined);
    input.store.setSlice("campaignState", undefined);
    input.store.setSlice("activePhaseId", undefined);
    reasonCodes.push(carry.reasonCode);
    return { hydrated: reasonCodes.length > 0, reasonCodes };
  }
  reasonCodes.push(
    keepHydratedDesk && !carry.carry
      ? "desk_carry_continue_hydrated"
      : carry.reasonCode,
  );

  const incoming = input.start.taskList;
  if (isExecutionChecklist(incoming)) {
    const current = input.store.getSlice<TaskList>("taskList");
    if (!isExecutionChecklist(current)) {
      input.store.setSlice("taskList", incoming);
      reasonCodes.push("tasklist_hydrated_from_start");
    }
  }
  input.store.setSlice("phaseBlocker", undefined);
  const hydratedDesk = input.store.getSlice<TaskList>("taskList");
  const plan =
    input.store.getSlice<PlanArtifact>("planArtifact") ??
    input.start.approvedPlan;
  if (dropUndeclaredVerifyRepair(hydratedDesk, plan)) {
    input.store.setSlice("taskList", undefined);
    reasonCodes.push("tasklist_dropped_undeclared_verify_repair");
  }
  const live = input.store.getSlice<TaskList>("taskList");
  const reopened = reopenBlockedPhase(live);
  if (reopened) {
    input.store.setSlice("taskList", reopened.list);
    reasonCodes.push(reopened.reasonCode);
  }

  const completed = input.start.completedPlanStepIds;
  if (completed && completed.length > 0) {
    const prior =
      input.store.getSlice<string[]>("completedPlanStepIds") ?? [];
    input.store.setSlice("completedPlanStepIds", [
      ...new Set([...prior, ...completed.filter((id) => id.trim().length > 0)]),
    ]);
    reasonCodes.push("completed_steps_hydrated_from_start");
  }

  return { hydrated: reasonCodes.length > 0, reasonCodes };
}

function dropUndeclaredVerifyRepair(
  list: TaskList | undefined,
  plan: PlanArtifact | undefined,
): boolean {
  if (!plan || !isVerifyRepairDesk(list)) return false;
  const command = repairDeskCommand(list);
  if (!command) return false;
  const declared = collectDeclaredVerifyCommands(plan);
  if (declared.length === 0) return false;
  return !declared.some(
    (item) =>
      commandLineSatisfies(command, item.command) ||
      commandLineSatisfies(item.command, command),
  );
}

function repairDeskCommand(list: TaskList | undefined): string | undefined {
  const fix = list?.items.find((item) => item.id === REPAIR_FIX_ID);
  const fromDetail = /Command:\s*([^—\n]+)/.exec(fix?.detail ?? "");
  if (fromDetail?.[1]?.trim()) return fromDetail[1].trim();
  const fromTitle = /Verification failed ·\s*(.+)$/.exec(fix?.title ?? "");
  return fromTitle?.[1]?.trim();
}
