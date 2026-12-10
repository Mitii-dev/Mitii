import type { PlanningDepth } from "../contracts";

export interface ShouldSealAgentPlanFirstInput {
  mode: "ask" | "plan" | "agent";
  planningDepth: PlanningDepth;
  /** Localized create/edit may skip the visible plan gate. */
  localizedCreate: boolean;
}

/**
 * Whether agent mode should seal to a visible plan route before mutate.
 *
 * Contract: planning **depth** owns Plan→Build. Risk owns grant approvalMode
 * (`every_mutation` vs `when_required`) — it must not force a read-only plan
 * route, or clear act asks lose write tools.
 */
export function shouldSealAgentPlanFirst(
  input: ShouldSealAgentPlanFirstInput,
): boolean {
  if (input.mode !== "agent") {
    return false;
  }
  if (input.localizedCreate) {
    return false;
  }
  return input.planningDepth === "visible";
}
