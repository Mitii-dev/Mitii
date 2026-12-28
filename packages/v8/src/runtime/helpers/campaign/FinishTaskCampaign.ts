import type { PlanArtifact } from "../../../modules/planning";
import {
  CLOSEOUT_CLAIM_CORRECTED,
  CLOSEOUT_CLAIM_CORRECTION_PREFIX,
  findCloseoutClaims,
} from "../../../modules/verification";
import {
  isEnvironmentLimitedRow,
  resolveActivePlanPhaseId,
  type TaskList,
} from "../../../modules/task-list";
import {
  resolveRunVerifyVerdict,
  type RunVerifyAgentOutcome,
} from "../verify/ResolveRunVerifyVerdict";

export interface FinishTaskCampaignResult {
  complete: boolean;
  blocked: boolean;
  reasonCode: string;
}

/**
 * Campaign finish requires every required task terminal and no blocked work.
 * A row this machine could not check (`blockedBy: environment`) is terminal:
 * the work is done and the closeout says what could not be verified here.
 */
export function finishTaskCampaign(
  taskList: TaskList | undefined,
): FinishTaskCampaignResult {
  if (!taskList?.items.length) {
    return { complete: false, blocked: false, reasonCode: "campaign_finish_empty" };
  }
  if (
    taskList.items.some(
      (item) => item.status === "blocked" && !isEnvironmentLimitedRow(item),
    )
  ) {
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
        .filter(
          (item) =>
            item.status === "done" ||
            item.status === "skipped" ||
            isEnvironmentLimitedRow(item),
        )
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
  verifyVerdict?: CloseoutVerifyVerdict;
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
    const more =
      files.length > CLOSEOUT_FILE_LIMIT
        ? ` and ${files.length - CLOSEOUT_FILE_LIMIT} more`
        : "";
    const changed =
      files.length > 0
        ? `Changed ${files.slice(0, CLOSEOUT_FILE_LIMIT).join(", ")}${more}.`
        : "Campaign complete.";
    return `${changed}${verifiedSentence(input.verifyVerdict, input.verifyNote)}`;
  }
  return undefined;
}

const CLOSEOUT_FILE_LIMIT = 8;

export type CloseoutVerifyVerdict = {
  outcome: "passed" | "failed" | "environment_limited" | "unverified";
  command?: string;
};

/** Closeout verdict from the shared run verdict; only a recorded pass says Verified. */
export function resolveCloseoutVerifyVerdict(input: {
  agentEvidence?: { outcome: string; command?: string };
  /**
   * Declared-command outcome the bridge also reads; when set (`none` = no
   * evidence) it wins over `agentEvidence.outcome`.
   */
  agentOutcome?: RunVerifyAgentOutcome | "none";
  runnerStatus?: string;
  invalidated?: boolean;
  hollowInline?: boolean;
}): CloseoutVerifyVerdict {
  const evidenceOutcome = input.agentEvidence?.outcome;
  const agent =
    input.agentOutcome !== undefined
      ? input.agentOutcome === "none"
        ? undefined
        : input.agentOutcome
      : evidenceOutcome === "passed" ||
          evidenceOutcome === "failed" ||
          evidenceOutcome === "could_not_run"
        ? evidenceOutcome
        : undefined;
  const verdict = resolveRunVerifyVerdict({
    ...(input.runnerStatus ? { runnerStatus: input.runnerStatus } : {}),
    ...(agent ? { agentOutcome: agent } : {}),
    ...(input.invalidated ? { invalidated: true } : {}),
    ...(input.hollowInline ? { hollowInline: true } : {}),
  });
  const command = input.agentEvidence?.command?.trim();
  const commandMatches =
    command !== undefined &&
    command.length > 0 &&
    CLOSEOUT_OUTCOME_BY_EVIDENCE[evidenceOutcome ?? ""] === verdict.closeoutOutcome;
  return {
    outcome: verdict.closeoutOutcome,
    ...(commandMatches ? { command } : {}),
  };
}

const CLOSEOUT_OUTCOME_BY_EVIDENCE: Record<string, CloseoutVerifyVerdict["outcome"]> = {
  passed: "passed",
  failed: "failed",
  could_not_run: "environment_limited",
};

function verifiedSentence(
  verdict: CloseoutVerifyVerdict | undefined,
  note: string | undefined,
): string {
  const trimmedNote = note?.trim();
  const command = verdict?.command ? `\`${verdict.command}\`` : "";
  switch (verdict?.outcome) {
    case undefined:
      return trimmedNote
        ? ` Verified: ${trimmedNote}.`
        : " Verification recorded from the run evidence.";
    case "passed":
      return ` Verified: ${trimmedNote || command || "checks passed"}.`;
    case "environment_limited":
      return command
        ? ` Not verified: ${command} could not run here (environment).`
        : " Not verified: the check could not run here (environment).";
    case "failed":
      return command ? ` Verification failed: ${command}.` : " Verification failed.";
    case "unverified":
      return " Not verified this run.";
  }
}

/**
 * One engine line when the answer claims what the verdict does not back
 * ("verified", "tests pass", "complete and working"). The model's own
 * sentences are never rewritten.
 */
export function closeoutClaimCorrection(
  answer: string | undefined,
  verdict: CloseoutVerifyVerdict | undefined,
): string | undefined {
  if (!answer || !verdict || verdict.outcome === "passed") return undefined;
  const claim = findCloseoutClaims(answer)[0];
  if (!claim) return undefined;
  const command = verdict.command ? ` (\`${verdict.command}\`)` : "";
  const reason =
    verdict.outcome === "failed"
      ? `verification failed${command}`
      : verdict.outcome === "environment_limited"
        ? `the check could not run here${command}`
        : "no check verified this run";
  return `${CLOSEOUT_CLAIM_CORRECTION_PREFIX} "${claim.phrase}", but ${reason}.`;
}

/** Reason codes for a final answer that carries the claim correction line. */
export function closeoutClaimReasonCodes(answer: string | undefined): string[] {
  return answer?.includes(CLOSEOUT_CLAIM_CORRECTION_PREFIX) ? [CLOSEOUT_CLAIM_CORRECTED] : [];
}

/** Append the campaign ending that matches the finish state. */
export function appendCampaignEnding(
  answer: string | undefined,
  input: Parameters<typeof formatCampaignEnding>[0],
): string | undefined {
  const ending = formatCampaignEnding(input);
  const correction = closeoutClaimCorrection(answer, input.verifyVerdict);
  if (!ending && !correction) return answer;
  return [answer ?? "", ending, correction].filter(Boolean).join("\n\n").trim();
}
