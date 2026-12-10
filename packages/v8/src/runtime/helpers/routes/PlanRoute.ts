import type { RouteBodyPlan } from "./types";

/**
 * Plan route: research grant, always 3A, enrich optional for draft, no verify.
 * Stops for host Build via `plan_approval_required` suspend (D1 = A) — never
 * auto-mutate. `runTurnLoop` stays false; Build/Approve starts a later execute.
 */
export function planRouteBody(): RouteBodyPlan {
  return {
    route: "plan",
    grantProfileHint: "research",
    runPlanPipeline: true,
    runEnrich: true,
    runTurnLoop: false,
    runVerify: false,
    exit: "suspend_plan_gate",
    reasonCodes: ["route_plan", "plan_exit_host_build_via_suspend"],
  };
}
