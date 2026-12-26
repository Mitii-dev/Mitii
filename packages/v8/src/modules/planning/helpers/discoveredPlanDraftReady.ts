/**
 * Draft readiness: when is a discover_and_plan JSON draft good enough to ship?
 */

import type {
  DiscoveredPlanDraft,
  DiscoveredPlanStep,
  PlanningParsedInput,
} from "../contracts";
import { assessDraftAntiInvent } from "./draftAntiInvent";
import { assessPlanGrounding } from "./assessPlanGrounding";
import { isHollowVerificationCommand } from "./hollowVerificationCommand";

const EVIDENCE_ONLY =
  /discovery_tool_read|discovery_root_peek|discovery_root_glob|situation_pack_surroundings|discovery_model_search/i;
const COMMANDISH =
  /`[^`]+`|\b(?:pnpm|npm|yarn|bun|npx|vitest|pytest|cargo)\b|\bgo\s+test\b/i;

export type DiscoveredPlanDraftReadyResult = {
  ok: boolean;
  reasonCodes: string[];
};

/**
 * Ready when there is ≥1 concrete Change (not evidence junk) and ≥1 Verify
 * with a real check command (step and/or verificationCommands). Soft bar —
 * hard caps still live in DISCOVERED_PLAN_POLICY.maxSteps.
 *
 * When `input` is provided, also reject drafts that invent unobserved
 * packages/* on layout/canonicalize asks.
 */
export function isDiscoveredPlanDraftReady(
  draft: DiscoveredPlanDraft,
  input?: PlanningParsedInput,
): DiscoveredPlanDraftReadyResult {
  const reasonCodes: string[] = [];
  const changes = draft.steps.filter(
    (step) => step.phaseHint === "change" && !isEvidenceOnlyStep(step),
  );
  const verifies = draft.steps.filter((step) => step.phaseHint === "verify");

  if (changes.length === 0) {
    reasonCodes.push("draft_missing_concrete_change");
  }
  if (verifies.length === 0) {
    reasonCodes.push("draft_missing_verify");
  }

  const thinTargets = changes.filter((step) => step.targetRefs.length === 0);
  if (changes.length > 0 && thinTargets.length === changes.length) {
    reasonCodes.push("draft_change_missing_targets");
  }

  const declaredVerify = [
    ...(draft.verificationCommands ?? []),
    ...verifies.map((step) => step.verification ?? ""),
  ]
    .map((command) => command.trim())
    .filter(Boolean);
  const hasVerifyCommand =
    declaredVerify.some((command) => !isHollowVerificationCommand(command)) ||
    verifies.some(
      (step) =>
        COMMANDISH.test(step.actionSummary) &&
        !isHollowVerificationCommand(step.verification ?? ""),
    );
  if (verifies.length > 0 && !hasVerifyCommand) {
    reasonCodes.push("draft_verify_missing_commands");
  }
  if (
    verifies.length > 0 &&
    declaredVerify.length > 0 &&
    declaredVerify.every((command) => isHollowVerificationCommand(command))
  ) {
    reasonCodes.push("draft_verify_hollow_command");
  }

  if (input) {
    const antiInvent = assessDraftAntiInvent({ draft, input });
    for (const code of antiInvent.reasonCodes) {
      reasonCodes.push(code);
    }
    const grounding = assessPlanGrounding(draft, input.discoveryBrief);
    for (const code of grounding.reasonCodes) {
      reasonCodes.push(code);
    }
  }

  if (reasonCodes.length === 0) {
    return { ok: true, reasonCodes: ["draft_ready"] };
  }
  return { ok: false, reasonCodes };
}

function isEvidenceOnlyStep(step: DiscoveredPlanStep): boolean {
  const blob = `${step.actionSummary} ${step.intent} ${step.expectedOutcome}`;
  return EVIDENCE_ONLY.test(blob);
}
