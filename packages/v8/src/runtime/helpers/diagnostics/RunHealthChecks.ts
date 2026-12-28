import { z } from "zod";

import {
  CLOSEOUT_CLAIM_CORRECTION_PREFIX,
  findCloseoutClaims,
} from "../../../modules/verification";

import type { RunRepeatedToolCall } from "./RunEventsSignals";

/**
 * Pass/fail checks over one session log, each tied to a known failure shape:
 * a verdict that ignores passing declared commands, a closeout that contradicts
 * the verdict, a discovery dig that ran into its cap, a tool call loop, and a
 * runner repair status labelled as "nothing to check".
 */

export const RUN_HEALTH_CHECK_IDS = [
  "declared_met_but_unverified",
  "closeout_contradicts_verdict",
  "discovery_hit_cap",
  "tool_loop",
  "runner_mislabel",
] as const;

/** Identical calls at or above this count are a loop, not a retry. */
export const TOOL_LOOP_MIN = 5;

export const runHealthCheckSchema = z
  .object({
    id: z.enum(RUN_HEALTH_CHECK_IDS),
    ok: z.boolean(),
    detail: z.string().max(300),
  })
  .strict();

export type RunHealthCheck = z.infer<typeof runHealthCheckSchema>;

export type RunHealthVerification = {
  status: string;
  runnerStatus?: string;
  reasonCodes: readonly string[];
  /** Outcome of each declared plan verify command (`met`, `not_run`, ...). */
  declaredOutcomes: readonly string[];
};

export type RunHealthSignals = {
  verifications: readonly RunHealthVerification[];
  /** Final answer of each run, with the verdict that run emitted, if any. */
  closeouts: readonly { answer: string; verificationStatus?: string }[];
  discoveryStops: readonly { reasonCode: string; modelTurns: number }[];
  repeatedToolCalls: readonly RunRepeatedToolCall[];
};

const VERIFIED = "verified_success";

export function runHealthChecks(signals: RunHealthSignals): RunHealthCheck[] {
  return [
    declaredMetButUnverified(signals.verifications),
    closeoutContradictsVerdict(signals.closeouts),
    discoveryHitCap(signals.discoveryStops),
    toolLoop(signals.repeatedToolCalls),
    runnerMislabel(signals.verifications),
  ].map((check) => ({ ...check, detail: check.detail.slice(0, 300) }));
}

function declaredMetButUnverified(
  verifications: readonly RunHealthVerification[],
): RunHealthCheck {
  const bad = verifications.find(
    (v) =>
      v.declaredOutcomes.length > 0 &&
      v.declaredOutcomes.every((outcome) => outcome === "met") &&
      v.status !== VERIFIED &&
      !v.reasonCodes.includes("stale_state_risk"),
  );
  return bad
    ? {
        id: "declared_met_but_unverified",
        ok: false,
        detail: `all ${bad.declaredOutcomes.length} declared checks met, verdict ${bad.status} (${bad.reasonCodes.join(",") || "-"}), runner ${bad.runnerStatus ?? "-"}`,
      }
    : { id: "declared_met_but_unverified", ok: true, detail: "no met-but-unverified verdict" };
}

function closeoutContradictsVerdict(
  closeouts: RunHealthSignals["closeouts"],
): RunHealthCheck {
  for (const closeout of closeouts) {
    if (closeout.verificationStatus === undefined || closeout.verificationStatus === VERIFIED) {
      continue;
    }
    // The engine already added its correction line under the claim.
    if (closeout.answer.includes(CLOSEOUT_CLAIM_CORRECTION_PREFIX)) continue;
    const claim = findCloseoutClaims(closeout.answer)[0];
    if (claim) {
      return {
        id: "closeout_contradicts_verdict",
        ok: false,
        detail: `answer says "${claim.phrase.slice(0, 80)}" (${claim.claimClass}) but verdict is ${closeout.verificationStatus}`,
      };
    }
  }
  return { id: "closeout_contradicts_verdict", ok: true, detail: "closeout matches verdict" };
}

function discoveryHitCap(stops: RunHealthSignals["discoveryStops"]): RunHealthCheck {
  if (stops.length === 0) {
    return { id: "discovery_hit_cap", ok: true, detail: "no discovery stop recorded" };
  }
  const capped = stops.find((stop) => stop.reasonCode.endsWith("_cap"));
  return capped
    ? {
        id: "discovery_hit_cap",
        ok: false,
        detail: `discovery stopped on ${capped.reasonCode} after ${capped.modelTurns} turns`,
      }
    : {
        id: "discovery_hit_cap",
        ok: true,
        detail: stops.map((stop) => `${stop.reasonCode}@${stop.modelTurns}`).join(", "),
      };
}

/**
 * A loop needs calls the log can prove identical: a summary that names more
 * than the tool, on a tool whose summary covers its whole input. Typed edits
 * summarise the path, not the patch, so repeated edits of one file are not a loop.
 */
function toolLoop(repeated: readonly RunRepeatedToolCall[]): RunHealthCheck {
  const loop = repeated.find(
    (call) =>
      call.count >= TOOL_LOOP_MIN &&
      call.summary.length > 0 &&
      call.summary !== call.toolName &&
      call.effect !== "mutate",
  );
  return loop
    ? {
        id: "tool_loop",
        ok: false,
        detail: `x${loop.count} ${loop.toolName} ${loop.summary}`.trim(),
      }
    : { id: "tool_loop", ok: true, detail: `no call repeated ${TOOL_LOOP_MIN}+ times` };
}

function runnerMislabel(verifications: readonly RunHealthVerification[]): RunHealthCheck {
  const bad = verifications.find(
    (v) =>
      v.runnerStatus?.startsWith("repair_") === true &&
      v.reasonCodes.includes("no_applicable_checks"),
  );
  return bad
    ? {
        id: "runner_mislabel",
        ok: false,
        detail: `runner ${bad.runnerStatus} reported as no_applicable_checks`,
      }
    : { id: "runner_mislabel", ok: true, detail: "runner status labelled correctly" };
}
