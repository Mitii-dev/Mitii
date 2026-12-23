import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import { turnLoopWithPorts } from "../../flow/steps/10-TurnLoopWithPorts";
import type { StepContext } from "../../flow/steps/StepContext";
import type { RuntimeDependencies } from "../../ports/RuntimeDependencies";
import { originalAskFromStore } from "../carry/HostSituationCarry";
import type { ObjectiveVerifyCheck } from "../verify/ObjectiveVerifyChecks";
import type { TaskSizeState } from "./RunReliability";
import { promoteToInternalPlan } from "./PromoteToInternalPlan";

const OBJECTIVE_REPAIR_SLICE = "objectiveRepairCount";

/** Failed objective checks promote small runs, then one repair loop. */
export async function promoteAfterObjectiveFail(input: {
  ctx: StepContext;
  deps?: RuntimeDependencies;
}): Promise<string[]> {
  const objective = input.ctx.store.getSlice<{
    ok?: boolean;
    failed?: ObjectiveVerifyCheck[];
  }>("objectiveChecks");
  if (objective?.ok !== false) return [];

  const reasonCodes: string[] = [];
  const size = input.ctx.store.getSlice<TaskSizeState>("taskSize");
  if (size?.band === "small") {
    const promoted = await promoteToInternalPlan(input.ctx, {
      band: "medium",
      source: "tripwire",
      reason: "objective_verify_failed",
    });
    reasonCodes.push(...promoted.reasonCodes);
    if (promoted.ok) reasonCodes.push("objective_promoted_internal");
  }

  const repairs = input.ctx.store.getSlice<number>(OBJECTIVE_REPAIR_SLICE) ?? 0;
  if (repairs < 1 && input.deps?.model) {
    input.ctx.store.setSlice(OBJECTIVE_REPAIR_SLICE, repairs + 1);
    const prior = input.ctx.input.message;
    input.ctx.input = {
      ...input.ctx.input,
      message: objectiveRepairMessage(
        objective.failed ?? [],
        originalAskFromStore(input.ctx.store, prior),
      ),
    };
    await turnLoopWithPorts(input.ctx, input.deps, { grant: undefined });
    input.ctx.input = { ...input.ctx.input, message: prior };
    reasonCodes.push("objective_repair_loop");
  }

  if (reasonCodes.length === 0) reasonCodes.push("objective_verify_failed");
  const decision = input.ctx.store.getSlice<RuntimeDecisionSketch>("decision");
  return decision ? reasonCodes : [...reasonCodes, "objective_missing_decision"];
}

function objectiveRepairMessage(
  failed: readonly ObjectiveVerifyCheck[],
  originalAsk?: string,
): string {
  const gone = failed
    .filter((check) => check.kind === "path_gone")
    .map((check) => check.path);
  const exists = failed
    .filter((check) => check.kind === "path_exists")
    .map((check) => check.path);
  return [
    "Objective checks failed. Finish the remaining path work, then verify.",
    gone.length > 0
      ? `These paths must be gone, including empty leftover folders: ${gone.join(", ")}.`
      : "",
    exists.length > 0 ? `These paths must exist: ${exists.join(", ")}.` : "",
    originalAsk ? `Original ask:\n${originalAsk}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
