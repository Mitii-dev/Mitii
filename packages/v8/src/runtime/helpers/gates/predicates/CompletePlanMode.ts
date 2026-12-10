import type { GateVerdict } from "../kinds";
import type { GateContext } from "../types";

/**
 * after_plan: plan mode / route=plan with a ready artifact → suspend for host
 * Build / Switch-to-Agent (`plan_approval_required`).
 *
 * Exit policy kind is `complete_plan_ready` (ready for Build); this predicate is
 * the I/O half — one suspension kind shared with agent planGate approval
 * (PLAN_REWRITE D1 = A). Without a ready plan, no-op so hollow clarify can own
 * the failure path.
 */
export function completePlanMode(ctx: GateContext): GateVerdict | undefined {
  if (ctx.mode !== "plan" && ctx.route !== "plan") {
    return undefined;
  }
  if (ctx.hasReadyPlan !== true) {
    return undefined;
  }
  return {
    action: "suspend",
    kind: "plan_approval_required",
    payload: {
      nextOnApprove: "host_build",
      planExitKind: "complete_plan_ready",
    },
    reasonCodes: [
      "gate_plan_ready_approval",
      "plan_exit_host_build_via_suspend",
    ],
  };
}
