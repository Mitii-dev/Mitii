import type { PlanArtifact } from "../../../modules/planning";
import {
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
import { coerceArgumentsToSchema } from "../../../tool-runtime";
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
import {
  applyEnvironmentBlock,
  ENVIRONMENT_LIMITED_BLOCKER_PREFIX,
  resolveEnvironmentBlock,
  type PhaseBlockerEnvironment,
} from "./EnvironmentLimitedBlock";
import {
  judgeIdenticalVerifyRerun,
  SETTLE_VERIFY_IDENTICAL_RERUN,
  waiveUnobservedExpectation,
} from "./IdenticalVerifyRerun";
import { settleActiveTask } from "./SettleActiveTask";
import { verifyMissingGuidance } from "./VerifyMissingGuidance";

/** Store slice holding the last recorded blocker; the turn loop stops on it. */
export const PHASE_BLOCKER_SLICE = "phaseBlocker" as const;

export interface PhaseBlockerRecord {
  taskId: string;
  summary: string;
  blocker?: string;
  /** Set when this machine refused the Verify check; finish reports it as environment-limited. */
  environment?: PhaseBlockerEnvironment;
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
 * Arrays or objects sent as JSON strings are coerced first and noted.
 */
export function recordPhaseOutcome(input: {
  store: EvidenceStore;
  args: unknown;
}): RecordPhaseOutcomeResult {
  const notes: string[] = [];
  const args = coerceArgumentsToSchema(input.args, phaseOutcomeClaimSchema, notes);
  const recorded = recordCoercedOutcome({ store: input.store, args });
  return notes.length > 0
    ? { ...recorded, reasonCodes: [...recorded.reasonCodes, ...notes] }
    : recorded;
}

function recordCoercedOutcome(input: {
  store: EvidenceStore;
  args: unknown;
  /** Set on the single re-judge after an unobserved expectation was dropped. */
  waived?: boolean;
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
  const mutations = mergeMutationEvidence(
    evidence.mutations,
    mutationsFromChangedPaths(campaignPaths),
  );
  const verdict = evaluatePhaseOutcome({
    item: active,
    claim,
    mutations,
    readPaths: [...(evidence.read ?? []), ...(evidence.written ?? [])],
    commandRuns: evidence.commands ?? [],
  });
  const reasonCodes = [`phase_outcome_${verdict.reasonCode}`];

  if (!verdict.accepted && verdict.reasonCode === "outcome_rejected_verify_missing") {
    const plan = input.store.getSlice<PlanArtifact>("planArtifact");
    const rerun = judgeIdenticalVerifyRerun({
      store: input.store,
      item: active,
      commands: evidence.commands ?? [],
      mutationCount: mutations.length,
      ...(plan ? { plan } : {}),
    });
    if (rerun.kind === "accept_on_exit" && !input.waived) {
      waiveUnobservedExpectation({
        store: input.store,
        taskList,
        taskId: active.id,
        command: rerun.command,
      });
      const accepted = recordCoercedOutcome({ ...input, waived: true });
      return {
        ...accepted,
        reasonCodes: [
          ...accepted.reasonCodes,
          SETTLE_VERIFY_IDENTICAL_RERUN,
          "settle_verify_expect_output_unobserved_waived",
        ],
      };
    }
    if (rerun.kind === "block") {
      clearOutcomeStall(input.store);
      blockActiveTask({
        store: input.store,
        taskList,
        taskId: active.id,
        summary: `\`${rerun.command}\` gave the same result again with nothing changed in between; it does not meet the declared expectation.`,
        blocker: SETTLE_VERIFY_IDENTICAL_RERUN,
      });
      return result({
        ok: false,
        reasonCode: verdict.reasonCode,
        reasonCodes: [...reasonCodes, SETTLE_VERIFY_IDENTICAL_RERUN],
        settled: false,
        blocked: true,
        payload: {
          phase: active.title,
          detail: `\`${rerun.command}\` was rerun with the same exit code and output and no edit in between; rerunning it again cannot change the result. The phase is blocked and the run stops here.`,
        },
      });
    }
  }

  if (!verdict.accepted) {
    const stall = trackOutcomeRejection({
      store: input.store,
      taskId: active.id,
      reasonCode: verdict.reasonCode,
      evidence,
    });
    if (stall.stalled) {
      clearOutcomeStall(input.store);
      const environment =
        verdict.reasonCode === "outcome_rejected_environment_limited"
          ? resolveEnvironmentBlock({
              item: active,
              commands: evidence.commands ?? [],
              ...(claim.outcome === "complete" && claim.verifiedBy
                ? { claimedCommand: claim.verifiedBy }
                : {}),
            })
          : undefined;
      blockActiveTask({
        store: input.store,
        taskList,
        taskId: active.id,
        summary: `Phase outcome rejected ${stall.count} times (${verdict.reasonCode}) with nothing new read, changed, or run in between.`,
        blocker: `outcome_stalled:${verdict.reasonCode}`,
        ...(environment ? { environment } : {}),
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
        next: rejectionGuidance(verdict.reasonCode, {
          item: active,
          commands: evidence.commands ?? [],
          taskList,
          plan: input.store.getSlice<PlanArtifact>("planArtifact"),
        }),
      },
    });
  }

  clearOutcomeStall(input.store);

  if (claim.outcome === "blocked") {
    const environment = resolveEnvironmentBlock({
      item: active,
      commands: evidence.commands ?? [],
    });
    const blockedIds = blockActiveTask({
      store: input.store,
      taskList,
      taskId: active.id,
      summary: claim.summary,
      blocker: claim.blocker,
      ...(environment ? { environment } : {}),
    });
    return result({
      ok: true,
      reasonCode: verdict.reasonCode,
      reasonCodes: environment
        ? [...reasonCodes, "phase_outcome_environment_limited_blocked"]
        : reasonCodes,
      settled: false,
      blocked: true,
      payload: {
        phase: active.title,
        detail: environment
          ? `This machine refused \`${environment.command}\` (${environment.kind}); ${blockedIds.length} Verify row(s) that need it are recorded as environment-limited. Run stops here.`
          : "Blocker recorded; run stops here.",
      },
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

/**
 * Block the active row and stop the run. An environment refusal also blocks
 * the same phase's Verify rows that need the same check. Returns blocked ids.
 */
export function blockActiveTask(input: {
  store: EvidenceStore;
  taskList: TaskList;
  taskId: string;
  summary: string;
  blocker?: string;
  environment?: PhaseBlockerEnvironment;
}): string[] {
  const applied = input.environment
    ? applyEnvironmentBlock({
        taskList: input.taskList,
        taskId: input.taskId,
        environment: input.environment,
      })
    : {
        taskList: {
          ...input.taskList,
          items: input.taskList.items.map((item) =>
            item.id === input.taskId ? { ...item, status: "blocked" as const } : item,
          ),
        },
        blockedIds: [input.taskId],
      };
  input.store.setSlice("taskList", applied.taskList);
  const blocker = input.environment
    ? `${ENVIRONMENT_LIMITED_BLOCKER_PREFIX}${input.environment.kind}`
    : input.blocker;
  const record: PhaseBlockerRecord = {
    taskId: input.taskId,
    summary: input.summary,
    ...(blocker ? { blocker } : {}),
    ...(input.environment ? { environment: input.environment } : {}),
  };
  input.store.setSlice(PHASE_BLOCKER_SLICE, record);
  return applied.blockedIds;
}

/** Phase bookkeeping is the runtime's; the user reads work, not ledger lines. */
const ACCEPTED_NEXT_STEP =
  "Recorded. Do not announce this to the user; continue with the next phase's work.";
const ACCEPTED_FINAL_STEP =
  "Recorded. Write the final answer about what the user asked for and what changed, not about phase bookkeeping.";

function rejectionGuidance(
  code: PhaseOutcomeReasonCode,
  context: {
    item?: TaskItem;
    commands: readonly RecordedCommandRun[];
    taskList: TaskList;
    plan?: PlanArtifact;
  },
): string {
  const { item, commands, taskList, plan } = context;
  switch (code) {
    case "outcome_rejected_writes_open":
      return "Edit the remaining paths, or list each one in `unchanged` with a reason after inspecting it, then call record_phase_outcome again.";
    case "outcome_rejected_unchanged_unread":
      return "Inspect the path with a read/list tool first, then declare it unchanged.";
    case "outcome_rejected_unchanged_out_of_scope":
      return "`unchanged` may only list this phase's declared write targets.";
    case "outcome_rejected_verify_missing":
      return verifyMissingGuidance({
        item,
        commands,
        ...(plan ? { plan } : {}),
        doneVerifyCommands: taskList.items
          .filter(
            (row) =>
              row.status === "done" && row.phaseId === item?.phaseId && row.verify,
          )
          .map((row) => row.verify!),
      });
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
