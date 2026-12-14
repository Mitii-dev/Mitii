import type { AgentEngineResumeInput } from "../../contracts/host";

/** Shape accepted by RuntimePipeline.resume. */
export interface AdaptedEngineResume {
  runId: string;
  message: string;
  mode?: "ask" | "plan" | "agent";
  decision:
    | "continue"
    | "approve"
    | "reject"
    | "clarify_answer"
    | "expand_grant";
  target?: "plan" | "mutation" | "grant";
  clarifyAnswer?: string;
  guidance?: string;
  /** W4 / D21 — strip dig transcript on plan Build. */
  clearContextOnBuild?: boolean;
  /** W9 / D19 — opt-in bounded living plan revise during execute. */
  livingPlanReviseEnabled?: boolean;
  approvedPlanFingerprint?: string;
  savedPlanPath?: string;
  /** Host approval override at resume time. */
  approvalMode?: "never" | "when_required" | "every_mutation";
}

/**
 * Map engine resume envelope → runtime resume decision + target.
 * `fallbackMessage` is the prior start message when checkpoint hydrate is absent.
 */
export function adaptEngineResumeToRuntime(params: {
  input: AgentEngineResumeInput;
  fallbackMessage: string;
  mode?: "ask" | "plan" | "agent";
}): AdaptedEngineResume {
  const { input, fallbackMessage, mode } = params;
  const savedPlanPath = input.savedPlanPath?.trim();
  const base = {
    runId: input.runId,
    mode,
    ...(savedPlanPath ? { savedPlanPath } : {}),
    ...(input.approvalMode ? { approvalMode: input.approvalMode } : {}),
  };

  if (input.clarificationAnswer) {
    // Keep the original ask as `message`; runtime resume amends with
    // `\nClarification: …`. Passing only the answer drops the objective and
    // re-routes thin follow-ups like "go ahead" as read-only research.
    return {
      ...base,
      decision: "clarify_answer",
      clarifyAnswer: input.clarificationAnswer,
      message: fallbackMessage,
    };
  }

  if (input.approval) {
    return {
      ...base,
      decision: input.approval.decision === "approved" ? "approve" : "reject",
      target: "mutation",
      message: fallbackMessage,
    };
  }

  if (input.planDecision) {
    const approved = input.planDecision.decision === "approved";
    const rejected = input.planDecision.decision === "rejected";
    return {
      ...base,
      decision: approved ? "approve" : rejected ? "reject" : "continue",
      target: "plan",
      guidance:
        input.planDecision.decision === "edited" ? "plan_edited" : undefined,
      message: fallbackMessage,
      ...(approved
        ? {
            clearContextOnBuild: input.planDecision.clearContextOnBuild !== false,
            livingPlanReviseEnabled:
              input.planDecision.livingPlanReviseEnabled !== false,
          }
        : {}),
    };
  }

  if (input.grantExpansion) {
    return {
      ...base,
      decision:
        input.grantExpansion.decision === "approved"
          ? "expand_grant"
          : "reject",
      target: "grant",
      message: fallbackMessage,
    };
  }

  if (input.continueDecision) {
    return {
      ...base,
      decision:
        input.continueDecision.decision === "continue" ? "continue" : "reject",
      guidance: input.continueDecision.guidance,
      message: input.continueDecision.guidance?.trim() || fallbackMessage,
    };
  }

  return {
    ...base,
    decision: "continue",
    message: fallbackMessage,
  };
}
