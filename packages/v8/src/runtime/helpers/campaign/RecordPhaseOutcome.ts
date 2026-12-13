import {
  evaluatePhaseOutcome,
  mergeMutationEvidence,
  mutationsFromChangedPaths,
  phaseOutcomeClaimSchema,
  type PhaseOutcomeClaim,
  type PhaseOutcomeReasonCode,
  type TaskList,
} from "../../../modules/task-list";
import type { TaskHandoffNote } from "../../contracts/handoff/TaskHandoffNote";
import {
  persistSettleResult,
  type ActiveTaskEvidence,
  type EvidenceStore,
} from "../task/ActiveTaskEvidence";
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
        next: rejectionGuidance(verdict.reasonCode),
      },
    });
  }

  if (claim.outcome === "blocked") {
    const items = taskList.items.map((item) =>
      item.id === active.id ? { ...item, status: "blocked" as const } : item,
    );
    input.store.setSlice("taskList", { ...taskList, items });
    const record: PhaseBlockerRecord = {
      taskId: active.id,
      summary: claim.summary,
      ...(claim.blocker ? { blocker: claim.blocker } : {}),
    };
    input.store.setSlice(PHASE_BLOCKER_SLICE, record);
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
    },
  });
}

function rejectionGuidance(code: PhaseOutcomeReasonCode): string {
  switch (code) {
    case "outcome_rejected_writes_open":
      return "Edit the remaining paths, or list each one in `unchanged` with a reason after inspecting it, then call record_phase_outcome again.";
    case "outcome_rejected_unchanged_unread":
      return "Inspect the path with a read/list tool first, then declare it unchanged.";
    case "outcome_rejected_unchanged_out_of_scope":
      return "`unchanged` may only list this phase's declared write targets.";
    case "outcome_rejected_verify_missing":
      return "Run the verification command, then pass its exact command line in `verifiedBy`.";
    case "outcome_rejected_no_evidence":
      return "No edit has landed for this phase. Make the edit, then report.";
    default:
      return "Continue the active phase.";
  }
}
