import {
  WINDOW_BUDGET_SCHEMA_VERSION,
  deriveWindowPolicy,
  type WindowPolicy,
} from "../../../modules/window-budget";
import {
  assertWindowBand,
  splitPlanExecuteBudgets,
} from "../../helpers/plan";
import type { StepContext } from "./StepContext";

/**
 * Step 1 — derive WindowPolicy from host context window (S11-BUDGET / S3A-WINDOW).
 * Numbers owned by window-budget module; runtime stores policy + band assert +
 * plan/execute budget split.
 */
export function applyWindowPolicy(ctx: StepContext): WindowPolicy | undefined {
  const contextWindowTokens =
    typeof ctx.input.contextWindowTokens === "number" &&
    ctx.input.contextWindowTokens > 0
      ? ctx.input.contextWindowTokens
      : 80_000;

  const mode =
    ctx.mode === "ask" || ctx.mode === "plan" || ctx.mode === "agent"
      ? ctx.mode
      : "agent";

  try {
    const policy = deriveWindowPolicy({
      schemaVersion: WINDOW_BUDGET_SCHEMA_VERSION,
      contextWindowTokens,
      mode,
      // Agent mutate runs keep verification repairs; low effort is host-only.
      ...(mode === "agent" ? { effort: "medium" as const } : {}),
    });
    const bandAssert = assertWindowBand({
      contextWindowTokens: policy.contextWindowTokens,
      policy,
    });
    // Plan mode: give the plan/discovery envelope 2× the agent plan share
    // (capped at half the run) so research can use Agent-like headroom.
    const split = splitPlanExecuteBudgets({
      maxModelCalls: policy.run.maxModelCalls,
      hardMaxModelCalls: policy.run.hardMaxModelCalls,
      maxToolCalls: policy.run.maxToolCalls,
      hardMaxToolCalls: policy.run.hardMaxToolCalls,
      planShare: mode === "plan" ? 0.5 : undefined,
    });
    const planBudget =
      mode === "plan"
        ? {
            maxModelCalls: Math.min(
              policy.run.maxModelCalls,
              Math.ceil(split.plan.maxModelCalls * 2),
            ),
            hardMaxModelCalls: Math.min(
              policy.run.hardMaxModelCalls,
              Math.ceil(split.plan.hardMaxModelCalls * 2),
            ),
            maxToolCalls: Math.min(
              policy.run.maxToolCalls,
              Math.ceil(split.plan.maxToolCalls * 2),
            ),
            hardMaxToolCalls: Math.min(
              policy.run.hardMaxToolCalls,
              Math.ceil(split.plan.hardMaxToolCalls * 2),
            ),
          }
        : split.plan;
    ctx.store.setSlice("windowPolicy", policy);
    ctx.store.setSlice("windowBand", {
      ...bandAssert,
      planBudget,
      executeBudget: split.execute,
      reasonCodes: [
        ...bandAssert.reasonCodes,
        ...split.reasonCodes,
        ...(mode === "plan" ? ["window_plan_mode_2x_plan_budget"] : []),
      ],
    });
    return policy;
  } catch {
    ctx.store.setSlice("windowPolicy", {
      applied: true,
      source: "runtime_fallback",
      contextWindowTokens,
      reasonCodes: ["window_policy_derive_failed"],
    });
    return undefined;
  }
}
