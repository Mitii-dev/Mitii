/**
 * Slice / plan progress fields for RuntimeRunResult assembly.
 */

import { isEnvironmentLimitedRow, type TaskList } from "../../../modules/task-list";
import type { CampaignState } from "../campaign";
import { buildSliceProgressHandoff } from "../task/BuildSliceProgressHandoff";

export function formatVerifyNote(input: {
  ranVerify?: boolean;
  runnerStatus?: string;
  reasonCodes?: readonly string[];
  agentEvidence?: string;
}): string | undefined {
  if (input.agentEvidence?.trim()) {
    return input.agentEvidence.trim();
  }
  if (!input.ranVerify) {
    return "Not required this turn";
  }
  switch (input.runnerStatus) {
    case "passed":
      return "Passed";
    case "failed":
      return "Failed";
    case "skipped":
      return "Skipped";
    case "unavailable":
      if (input.reasonCodes?.includes("verification_runner_inline")) {
        return "Finish-phase verify stub only — no checks executed";
      }
      if (input.reasonCodes?.includes("verification_runner_needs_input")) {
        return "Finish-phase verify lacked workspace pin/input";
      }
      return "Finish-phase verify unavailable — use a selective test command";
    case "blocked":
      return "Blocked";
    case "repair_requested":
    case "repair_capped":
      return `Needs repair (${input.runnerStatus})`;
    default:
      if (input.reasonCodes?.includes("verification_runner_inline")) {
        return "Finish-phase verify stub only — no checks executed";
      }
      return "Finish-phase verify ran without a clear result";
  }
}

/** True when the answer already embeds a next-slice / leftover handoff. */
export function answerAlreadyHasSliceHandoff(answer: string): boolean {
  return (
    /want me to start the next slice/i.test(answer) ||
    /say \*\*continue\*\* to finish/i.test(answer) ||
    /open checklist items remain/i.test(answer) ||
    /related work may still be open/i.test(answer) ||
    /implementation of \*\*/i.test(answer) ||
    /next we still have \*\*/i.test(answer) ||
    /\|\s*\*\*Next\*\*\s*\|/i.test(answer)
  );
}

export function sliceProgressFields(
  store: {
    getSlice: <T>(key: string) => T | undefined;
  },
  options?: {
    /** Ask mode must not leak campaign desk / Continue into the result. */
    mode?: "ask" | "plan" | "agent";
    appendLeftover?: boolean;
    advancedThisTurnIds?: readonly string[];
    changedFiles?: readonly string[];
    verifyNote?: string;
  },
) {
  const planArtifact = store.getSlice<Record<string, unknown>>("planArtifact");
  // Ask never owns a checklist — omit taskList / nextAction / progress.
  if (options?.mode === "ask") {
    return {
      ...(planArtifact ? { plan: planArtifact } : {}),
    };
  }
  const taskList = store.getSlice<TaskList>("taskList");
  const completedPlanStepIds = store.getSlice<string[]>("completedPlanStepIds");
  const nextPlanPhaseOffer = store.getSlice<string>("nextPlanPhaseOffer");
  const campaign = store.getSlice<CampaignState>("campaignState");
  const handoff = buildSliceProgressHandoff({
    ...(planArtifact ? { plan: planArtifact } : {}),
    ...(taskList ? { taskList } : {}),
    ...(completedPlanStepIds ? { completedPlanStepIds } : {}),
    ...(typeof nextPlanPhaseOffer === "string"
      ? { nextPlanPhaseOffer }
      : {}),
    ...(campaign?.activePhaseName
      ? { campaignActivePhaseName: campaign.activePhaseName }
      : {}),
    appendLeftover: options?.appendLeftover === true,
    ...(options?.advancedThisTurnIds?.length
      ? { advancedThisTurnIds: options.advancedThisTurnIds }
      : {}),
    ...(options?.changedFiles?.length
      ? { changedFiles: options.changedFiles }
      : {}),
    ...(options?.verifyNote ? { verifyNote: options.verifyNote } : {}),
  });
  const allocation = store.getSlice<{ status?: string; phaseId?: string }>(
    "phaseAllocation",
  );
  const storedPhaseStatus = store.getSlice<string>("phaseStatus");
  const blocked = Boolean(
    taskList?.items.some(
      (item) => item.status === "blocked" && !isEnvironmentLimitedRow(item),
    ),
  );
  const phaseStatus = blocked
    ? "blocked"
    : allocation?.status === "paused" || storedPhaseStatus === "paused"
      ? "paused"
      : campaign && !campaign.deskOpen
        ? "done"
        : campaign
          ? "running"
          : undefined;
  const phases = Array.isArray(planArtifact?.phases)
    ? (planArtifact.phases as Array<{ id?: unknown; name?: unknown }>)
        .filter(
          (phase) =>
            typeof phase.id === "string" && typeof phase.name === "string",
        )
        .map((phase) => {
          const id = String(phase.id);
          const name = String(phase.name);
          const done = campaign?.completedPhaseIds.includes(id) === true;
          const active = campaign?.activePhaseId === id;
          return {
            id,
            name: name.slice(0, 120),
            status: done
              ? ("done" as const)
              : active && phaseStatus === "paused"
                ? ("paused" as const)
                : active && phaseStatus === "blocked"
                  ? ("blocked" as const)
                  : active
                    ? ("active" as const)
                    : ("pending" as const),
          };
        })
    : undefined;

  return {
    ...(planArtifact ? { plan: planArtifact } : {}),
    ...(taskList ? { taskList } : {}),
    ...handoff,
    ...(handoff.progress && campaign
      ? {
          progress: {
            ...handoff.progress,
            activePhaseId: campaign.activePhaseId,
            completedPhaseIds: campaign.completedPhaseIds,
            ...(phaseStatus ? { phaseStatus } : {}),
            ...(phases ? { phases } : {}),
          },
        }
      : {}),
  };
}

export function mergeAnswerWithLeftover(
  trimmed: string | undefined,
  leftover: string | undefined,
): string | undefined {
  if (leftover && trimmed) {
    return answerAlreadyHasSliceHandoff(trimmed)
      ? trimmed
      : `${trimmed}\n\n${leftover}`;
  }
  if (leftover && !trimmed) return leftover;
  return trimmed;
}
