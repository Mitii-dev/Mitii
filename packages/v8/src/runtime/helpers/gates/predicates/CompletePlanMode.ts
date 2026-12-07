import type { GateVerdict } from "../kinds";
import type { GateContext } from "../types";

/**
 * after_plan: plan mode / route=plan with a ready artifact → suspend for host
 * Build / Switch-to-Agent (plan_approval_required). Without a ready plan, no-op
 * so hollow clarify can own the failure path.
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
    payload: {},
    reasonCodes: ["gate_plan_ready_approval"],
  };
}
