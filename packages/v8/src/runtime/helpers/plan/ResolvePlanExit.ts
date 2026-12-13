/**
 * S3A-EXIT — 3A.4 exit policy (§6.4 / PLAN_REWRITE D1).
 *
 * `complete_plan_ready` means “ready for host Build.” The after_plan gate
 * implements that via suspend `plan_approval_required` + `nextOnApprove: host_build`
 * — not a silent COMPLETE without a CTA. Agent visible+planGate uses the same
 * suspend kind with `nextOnApprove: replate_execute`.
 */

export type PlanExitKind =
  | "complete_plan_ready"
  | "suspend_plan_approval"
  | "suspend_clarify_hollow"
  | "continue_internal"
  | "skip";

export interface ResolvePlanExitInput {
  mode?: "ask" | "plan" | "agent";
  route?: string;
  planGate?: "none" | "required_before_execute";
  planningDepth?: "none" | "internal" | "visible";
  hollow?: boolean;
  /** Plan pipeline actually ran. */
  planRan?: boolean;
}

export interface ResolvePlanExitResult {
  kind: PlanExitKind;
  nextOnApprove?: "replate_execute" | "host_build";
  reasonCodes: string[];
}

export function resolvePlanExit(
  input: ResolvePlanExitInput,
): ResolvePlanExitResult {
  if (!input.planRan) {
    return { kind: "skip", reasonCodes: ["plan_exit_skipped_no_plan"] };
  }

  if (input.hollow) {
    const visibleAgentPlan =
      input.mode === "agent" &&
      (input.route === "plan" || input.planningDepth === "visible");
    // Internal agent plans may continue. Visible / route=plan must not execute a skeleton.
    if (input.mode === "agent" && !visibleAgentPlan) {
      return {
        kind: "continue_internal",
        reasonCodes: ["plan_exit_hollow_agent_continue"],
      };
    }
    return {
      kind: "suspend_clarify_hollow",
      reasonCodes: ["plan_exit_hollow_clarify"],
    };
  }

  // mode=plan or route=plan: ready for host Build (gate → plan_approval_required).
  if (input.mode === "plan" || input.route === "plan") {
    return {
      kind: "complete_plan_ready",
      nextOnApprove: "host_build",
      reasonCodes: [
        "plan_exit_complete_plan_mode",
        "plan_exit_host_build_via_suspend",
      ],
    };
  }

  if (
    input.planningDepth === "visible" &&
    input.planGate === "required_before_execute"
  ) {
    return {
      kind: "suspend_plan_approval",
      nextOnApprove: "replate_execute",
      reasonCodes: ["plan_exit_suspend_approval"],
    };
  }

  if (input.planningDepth === "internal") {
    return {
      kind: "continue_internal",
      reasonCodes: ["plan_exit_continue_internal"],
    };
  }

  return {
    kind: "continue_internal",
    reasonCodes: ["plan_exit_continue_default"],
  };
}
