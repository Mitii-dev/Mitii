/**
 * Codex-like admission: Automatic ⇒ mode ≠ Plan (PLAN_REWRITE W7 / D5).
 * Unattended origins must not start plan mode or auto-drive a pending
 * plan_approval_required Build — host user actions only.
 */

export type AutomationOrigin = "user" | "automation" | "api" | string;

export type AdmitAutomationStartInput = {
  mode?: "ask" | "plan" | "agent" | string;
  origin?: AutomationOrigin;
  /** Pending suspension when starting/resuming. */
  suspensionKind?: string;
  /**
   * Host resume of plan_approval with an explicit decision is allowed even
   * from API when the host is acting as the user CTA (Build/Approve).
   */
  planDecision?: "approve" | "steer" | "reject" | string;
};

export type AdmissionReasonCode =
  | "admission_interactive_ok"
  | "admission_automation_ok"
  | "admission_reject_automation_plan_mode"
  | "admission_reject_automation_plan_build"
  | "automation_origin"
  | "api_origin";

export type AdmitAutomationStartResult =
  | { ok: true; reasonCodes: AdmissionReasonCode[] }
  | { ok: false; reasonCodes: AdmissionReasonCode[]; message: string };

const UNATTENDED = new Set(["automation", "api"]);

export function isUnattendedOrigin(origin?: string): boolean {
  return origin != null && UNATTENDED.has(origin);
}

/**
 * Reject unattended starts that would run Plan or auto-Build a suspended plan.
 */
export function admitAutomationStart(
  input: AdmitAutomationStartInput,
): AdmitAutomationStartResult {
  const origin = input.origin ?? "user";
  if (!isUnattendedOrigin(origin)) {
    return { ok: true, reasonCodes: ["admission_interactive_ok"] };
  }

  if (input.mode === "plan") {
    return {
      ok: false,
      reasonCodes: [
        "admission_reject_automation_plan_mode",
        origin === "api" ? "api_origin" : "automation_origin",
      ],
      message:
        "Automation cannot start Plan mode. Use mode=agent for unattended runs, or start Plan from an interactive host.",
    };
  }

  if (
    input.suspensionKind === "plan_approval_required" &&
    !input.planDecision
  ) {
    return {
      ok: false,
      reasonCodes: [
        "admission_reject_automation_plan_build",
        origin === "api" ? "api_origin" : "automation_origin",
      ],
      message:
        "Automation cannot auto-Build a suspended plan. Resume with an explicit planDecision from a host user action.",
    };
  }

  return {
    ok: true,
    reasonCodes: [
      "admission_automation_ok",
      origin === "api" ? "api_origin" : "automation_origin",
    ],
  };
}
