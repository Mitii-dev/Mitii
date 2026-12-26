import {
  commandLineSatisfies,
  evaluatePhaseOutcome,
  mergeMutationEvidence,
  mutationsFromChangedPaths,
  phaseOutcomeClaimSchema,
  type PhaseOutcomeClaim,
  type PhaseOutcomeReasonCode,
  type RecordedCommandRun,
  type TaskItem,
  type TaskList,
} from "../../../modules/task-list";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";
import {
  persistSettleResult,
  type ActiveTaskEvidence,
  type EvidenceStore,
} from "../task/ActiveTaskEvidence";
import {
  clearOutcomeStall,
  trackOutcomeRejection,
} from "./PhaseOutcomeStall";
import { settleActiveTask } from "./SettleActiveTask";

/** Store slice holding the last recorded blocker; the turn loop stops on it. */
export const PHASE_BLOCKER_SLICE = "phaseBlocker" as const;

export interface PhaseBlockerRecord {
  taskId: string;
  summary: string;
  blocker?: string;
}

export interface RecordPhaseOutcomeResult {
  ok: boolean;
  reasonCode: PhaseOutcomeReasonCode | "invalid_arguments";
  /** JSON payload returned to the model as the tool result. */
  content: string;
  reasonCodes: string[];
  settled: boolean;
  blocked: boolean;
}

const EXAMPLE =
  '{"outcome":"complete","summary":"…","unchanged":[{"path":"…","reason":"…"}]}';

function result(
  fields: Omit<RecordPhaseOutcomeResult, "content"> & {
    payload: Record<string, unknown>;
  },
): RecordPhaseOutcomeResult {
  const { payload, ...rest } = fields;
  return {
    ...rest,
    content: JSON.stringify({ ok: rest.ok, reason: rest.reasonCode, ...payload }),
  };
}

/**
 * Validate an agent-reported outcome against recorded evidence and settle or
 * block the active row. The engine decides; the claim alone never advances.
 */
export function recordPhaseOutcome(input: {
  store: EvidenceStore;
  args: unknown;
}): RecordPhaseOutcomeResult {
  const parsed = phaseOutcomeClaimSchema.safeParse(input.args);
  if (!parsed.success) {
    return result({
      ok: false,
      reasonCode: "invalid_arguments",
      reasonCodes: ["phase_outcome_invalid_arguments"],
      settled: false,
      blocked: false,
      payload: {
        issues: parsed.error.issues
          .slice(0, 4)
          .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`),
        example: EXAMPLE,
      },
    });
  }
  const claim: PhaseOutcomeClaim = parsed.data;

  const taskList = input.store.getSlice<TaskList>("taskList");
  const active = taskList?.items.find((item) => item.status === "active");
  if (!taskList || !active) {
    return result({
      ok: false,
      reasonCode: "outcome_rejected_no_active_task",
      reasonCodes: ["phase_outcome_no_active_task"],
      settled: false,
      blocked: false,
      payload: { detail: "There is no active phase to report on." },
    });
  }

  const evidence =
    input.store.getSlice<ActiveTaskEvidence>("activeTaskEvidence") ?? {};
  const campaignPaths = [
    ...(input.store.getSlice<string[]>("changedFiles") ?? []),
    ...(input.store.getSlice<string[]>("mutatedPaths") ?? []),
  ];
  const verdict = evaluatePhaseOutcome({
    item: active,
    claim,
    mutations: mergeMutationEvidence(
      evidence.mutations,
      mutationsFromChangedPaths(campaignPaths),
    ),
    readPaths: [...(evidence.read ?? []), ...(evidence.written ?? [])],
    commandRuns: evidence.commands ?? [],
  });
  const reasonCodes = [`phase_outcome_${verdict.reasonCode}`];

  if (!verdict.accepted) {
    const stall = trackOutcomeRejection({
      store: input.store,
      taskId: active.id,
      reasonCode: verdict.reasonCode,
      evidence,
    });
    if (stall.stalled) {
      clearOutcomeStall(input.store);
      blockActiveTask({
        store: input.store,
        taskList,
        taskId: active.id,
        summary: `Phase outcome rejected ${stall.count} times (${verdict.reasonCode}) with nothing new read, changed, or run in between.`,
        blocker: `outcome_stalled:${verdict.reasonCode}`,
      });
      return result({
        ok: false,
        reasonCode: verdict.reasonCode,
        reasonCodes: [...reasonCodes, "phase_outcome_stalled_blocked"],
        settled: false,
        blocked: true,
        payload: {
          phase: active.title,
          detail:
            "The same outcome was rejected repeatedly with no new evidence; the phase is blocked and the run stops here.",
        },
      });
    }
    return result({
      ok: false,
      reasonCode: verdict.reasonCode,
      reasonCodes,
      settled: false,
      blocked: false,
      payload: {
        phase: active.title,
        ...(verdict.remainingPaths.length > 0
          ? { remainingPaths: verdict.remainingPaths }
          : {}),
        next: rejectionGuidance(verdict.reasonCode, active, evidence.commands ?? []),
      },
    });
  }

  clearOutcomeStall(input.store);

  if (claim.outcome === "blocked") {
    blockActiveTask({
      store: input.store,
      taskList,
      taskId: active.id,
      summary: claim.summary,
      blocker: claim.blocker,
    });
    return result({
      ok: true,
      reasonCode: verdict.reasonCode,
      reasonCodes,
      settled: false,
      blocked: true,
      payload: { phase: active.title, detail: "Blocker recorded; run stops here." },
    });
  }

  const unchangedNote =
    verdict.acceptedUnchanged.length > 0
      ? ` No edit needed: ${verdict.acceptedUnchanged
          .map((entry) => `${entry.path} (${entry.reason})`)
          .join("; ")}`
      : "";
  const settled = settleActiveTask({
    taskList,
    handoffs: input.store.getSlice<TaskHandoffNote[]>("taskHandoffs"),
    outcomeAccepted: true,
    doneSummary: `${claim.summary}${unchangedNote}`.slice(0, 900),
    store: input.store,
  });
  persistSettleResult(input.store, settled);
  reasonCodes.push(...settled.reasonCodes);
  const next = settled.taskList.items.find((item) => item.status === "active");
  return result({
    ok: settled.advanced,
    reasonCode: verdict.reasonCode,
    reasonCodes,
    settled: settled.advanced,
    blocked: false,
    payload: {
      phase: active.title,
      ...(next ? { nextPhase: next.title } : { detail: "All phases settled." }),
      next: next ? ACCEPTED_NEXT_STEP : ACCEPTED_FINAL_STEP,
    },
  });
}

function blockActiveTask(input: {
  store: EvidenceStore;
  taskList: TaskList;
  taskId: string;
  summary: string;
  blocker?: string;
}): void {
  const items = input.taskList.items.map((item) =>
    item.id === input.taskId ? { ...item, status: "blocked" as const } : item,
  );
  input.store.setSlice("taskList", { ...input.taskList, items });
  const record: PhaseBlockerRecord = {
    taskId: input.taskId,
    summary: input.summary,
    ...(input.blocker ? { blocker: input.blocker } : {}),
  };
  input.store.setSlice(PHASE_BLOCKER_SLICE, record);
}

/** Phase bookkeeping is the runtime's; the user reads work, not ledger lines. */
const ACCEPTED_NEXT_STEP =
  "Recorded. Do not announce this to the user; continue with the next phase's work.";
const ACCEPTED_FINAL_STEP =
  "Recorded. Write the final answer about what the user asked for and what changed, not about phase bookkeeping.";

function rejectionGuidance(
  code: PhaseOutcomeReasonCode,
  item?: TaskItem,
  commands: readonly RecordedCommandRun[] = [],
): string {
  switch (code) {
    case "outcome_rejected_writes_open":
      return "Edit the remaining paths, or list each one in `unchanged` with a reason after inspecting it, then call record_phase_outcome again.";
    case "outcome_rejected_unchanged_unread":
      return "Inspect the path with a read/list tool first, then declare it unchanged.";
    case "outcome_rejected_unchanged_out_of_scope":
      return "`unchanged` may only list this phase's declared write targets.";
    case "outcome_rejected_verify_missing":
      return verifyMissingGuidance(item, commands);
    case "outcome_rejected_verify_timed_out":
      return "The verification command did not exit within the time limit; running the same line again will stop at the same limit. Run a narrower form that finishes (a subset of the tests, or a longer `timeoutSec` if the tool allows), or report outcome `blocked` with the partial output it produced.";
    case "outcome_rejected_environment_limited":
      return "The verification command ran but its environment refused part of it (see the command's error output). Running variants of it will not change that. Report outcome `blocked` and name the refused operation as the blocker, with what did pass.";
    case "outcome_rejected_no_evidence":
      return "Nothing is recorded for this phase yet (no edit and no successful program run). Do the work the ask requires, then report. If it cannot be done, report outcome `blocked` and say what stopped it.";
    case "outcome_rejected_command_failed":
      return "The command ran but did not succeed (non-zero exit or stopped at its time limit). Correct the cause and rerun it, or report outcome `blocked` with what failed and any results it produced before stopping.";
    default:
      return "Continue the active phase.";
  }
}

function verifyMissingGuidance(
  item: TaskItem | undefined,
  commands: readonly RecordedCommandRun[],
): string {
  const declared = item?.verify?.trim();
  if (!declared) {
    return "Run the verification command, then pass its exact command line in `verifiedBy`.";
  }
  const matched = commands.filter((run) =>
    [run.commandLine, run.programLine]
      .filter((line): line is string => Boolean(line))
      .some((line) => commandLineSatisfies(line, declared)),
  );
  const expected = [
    `exit ${item?.expectedExit ?? 0}`,
    item?.expectOutput ? `output containing ${JSON.stringify(item.expectOutput)}` : "",
  ]
    .filter(Boolean)
    .join(" and ");
  if (matched.length === 0) {
    return `Run the declared verification command \`${declared}\` (${expected}), then pass its exact command line in \`verifiedBy\`.`;
  }
  const last = matched[matched.length - 1]!;
  const excerpt = (last.outputExcerpt ?? "").trim().slice(0, 180);
  return [
    `The declared command \`${declared}\` ran, but it did not meet ${expected}.`,
    excerpt ? `Last recorded output: ${excerpt}` : "",
    "Fix the command output or the implementation, rerun that same command, then report again. Do not search engine files or paths outside the workspace.",
  ]
    .filter(Boolean)
    .join(" ");
}
