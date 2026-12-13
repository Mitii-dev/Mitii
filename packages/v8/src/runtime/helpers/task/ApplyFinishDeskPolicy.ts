/**
 * Finish-path desk policy: verify-repair seal/update/restore, then weak-desk reconcile.
 * Keeps AssembleRuntimeStartResult under the line-budget and owns one action.
 *
 * Trust rule: open campaign keeps Plan Continue. Repair seals only after the
 * campaign has no open items (or the user is already on the repair desk).
 * Review/answer routes never invent Address verification as the live desk.
 */

import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import { syncCampaignStateOnStore } from "../campaign";
import { reconcileExecutionDeskOnFinish } from "../plan/MaterializeExecutionDesk";
import { allowsVerifyRepairSeal } from "./AllowsVerifyRepairSeal";
import { deferVerifyRepairOnOpenCampaign } from "./DeferVerifyRepairOnOpenCampaign";
import { promotePendingVerifyRepair } from "./PromotePendingVerifyRepair";
import {
  clearOrRestoreAfterVerifyPass,
  isVerifyDeskSoftPass,
  isVerifyRepairDesk,
  sealVerifyRepairDesk,
  updateVerifyRepairDeskOnFail,
} from "./SealVerifyRepairDesk";
import type { AgentVerifyEvidence } from "./SummarizeAgentVerifyEvidence";

export type FinishDeskStore = {
  getSlice: <T>(key: string) => T | undefined;
  setSlice: (key: string, value: unknown) => void;
};

function failureFieldsFromInput(input: {
  agentEvidence?: AgentVerifyEvidence;
  runnerStatus?: string;
  checksRun?: readonly string[];
  changedFiles: readonly string[];
  editsLanded: boolean;
}) {
  const failureNote =
    input.agentEvidence?.note ??
    (input.runnerStatus
      ? `Verification ${input.runnerStatus}`
      : "Verification failed");
  return {
    failureNote,
    ...(input.agentEvidence?.command
      ? { failedCommand: input.agentEvidence.command }
      : {}),
    ...(input.agentEvidence?.hint ? { hint: input.agentEvidence.hint } : {}),
    ...(input.checksRun?.length ? { checksRun: input.checksRun } : {}),
    ...(input.editsLanded ? { changedFiles: input.changedFiles } : {}),
  };
}

export function applyFinishDeskPolicy(input: {
  store: FinishDeskStore;
  mode: "ask" | "plan" | "agent";
  sealRepair: boolean;
  verifyPassed: boolean;
  finishStatus: "completed" | "cancelled" | "suspended" | "failed" | "partially_completed";
  agentEvidence?: AgentVerifyEvidence;
  runnerStatus?: string;
  runnerReasonCodes?: readonly string[];
  checksRun?: readonly string[];
  changedFiles: readonly string[];
  editsLanded: boolean;
  answer?: string;
  /** Decision route — review/answer must not seal repair into the Plan strip. */
  route?: string;
}): { reasonCodes: string[] } {
  const reasonCodes: string[] = [];
  const { store, mode } = input;

  if (mode === "agent" && input.sealRepair) {
    const currentDesk = store.getSlice<TaskList>("taskList");
    const failureFields = failureFieldsFromInput(input);

    if (currentDesk && isVerifyRepairDesk(currentDesk)) {
      store.setSlice(
        "taskList",
        updateVerifyRepairDeskOnFail({
          current: currentDesk,
          ...failureFields,
          editsLanded: input.editsLanded,
        }),
      );
      store.setSlice("verifyRepairPending", undefined);
      reasonCodes.push("tasklist_updated_verify_repair");
      return { reasonCodes };
    }

    const deferred = deferVerifyRepairOnOpenCampaign({
      store,
      ...failureFields,
    });
    if (deferred.deferred) {
      return { reasonCodes: deferred.reasonCodes };
    }

    if (!allowsVerifyRepairSeal(input.route)) {
      reasonCodes.push("tasklist_verify_repair_skipped_non_execute_route");
      return { reasonCodes };
    }

    if (currentDesk && !isVerifyRepairDesk(currentDesk)) {
      store.setSlice("priorExecutionTaskList", currentDesk);
    }
    store.setSlice("taskList", sealVerifyRepairDesk(failureFields));
    store.setSlice("verifyRepairPending", undefined);
    reasonCodes.push("tasklist_sealed_verify_repair");
    return { reasonCodes };
  }

  // Green selective tests OR env/infra soft-pass — restore campaign so Continue
  // is not stuck on Fix→Re-verify after sandbox/EPERM noise.
  const softPass =
    input.verifyPassed ||
    isVerifyDeskSoftPass({
      ...(input.agentEvidence ? { agentEvidence: input.agentEvidence } : {}),
      ...(input.runnerStatus ? { runnerStatus: input.runnerStatus } : {}),
      ...(input.runnerReasonCodes?.length
        ? { runnerReasonCodes: input.runnerReasonCodes }
        : {}),
    });

  if (mode === "agent" && softPass) {
    store.setSlice("verifyRepairPending", undefined);
    const currentDesk = store.getSlice<TaskList>("taskList");
    if (isVerifyRepairDesk(currentDesk)) {
      const restored = clearOrRestoreAfterVerifyPass({
        current: currentDesk,
        prior: store.getSlice<TaskList>("priorExecutionTaskList"),
      });
      store.setSlice("taskList", restored.taskList);
      store.setSlice("priorExecutionTaskList", undefined);
      reasonCodes.push(...restored.reasonCodes);
    }
  }

  if (mode === "agent" && !input.sealRepair && !softPass) {
    const promoted = promotePendingVerifyRepair({
      store,
      ...(input.route ? { route: input.route } : {}),
    });
    if (promoted.promoted) {
      return { reasonCodes: promoted.reasonCodes };
    }
  }

  if (
    input.finishStatus !== "completed" ||
    input.sealRepair ||
    isVerifyRepairDesk(store.getSlice<TaskList>("taskList"))
  ) {
    return { reasonCodes };
  }

  const reconciled = reconcileExecutionDeskOnFinish({
    plan: store.getSlice<PlanArtifact>("planArtifact"),
    answer: input.answer,
    current: store.getSlice<TaskList>("taskList"),
  });

  if (reconciled.status === "applied" && reconciled.taskList) {
    store.setSlice("taskList", reconciled.taskList);
    reasonCodes.push(...reconciled.reasonCodes);
  } else if (reconciled.clearedWeak) {
    // Clears weak invents and leaked discovery so Continue is not "Find entrypoint".
    store.setSlice("taskList", undefined);
    reasonCodes.push(...reconciled.reasonCodes);
  }

  const campaignSync = syncCampaignStateOnStore({
    store,
    plan: store.getSlice<PlanArtifact>("planArtifact"),
    taskList: store.getSlice<TaskList>("taskList"),
  });
  reasonCodes.push(...campaignSync.reasonCodes);

  return { reasonCodes };
}
