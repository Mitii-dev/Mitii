import type { TaskList } from "../../../modules/task-list";
import type { StepContext } from "../../flow/steps/StepContext";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import { evaluatePromotionTripwires } from "./PromotionTripwires";
import {
  promoteToInternalPlan,
  type PromotionRequest,
} from "./PromoteToInternalPlan";
import type { TaskSizeState } from "./RunReliability";

export async function maybePromoteAfterTurn(input: {
  ctx: StepContext;
  modelCalls: number;
  finishAttempted?: boolean;
}): Promise<string[]> {
  const { ctx } = input;
  const decision = ctx.store.getSlice<RuntimeDecisionSketch>("decision");
  const pending = ctx.store.getSlice<PromotionRequest>("promotionRequest");
  const files = [
    ...new Set([
      ...(ctx.store.getSlice<string[]>("changedFiles") ?? []),
      ...(ctx.store.getSlice<string[]>("mutatedPaths") ?? []),
    ]),
  ];
  const windowPolicy = ctx.store.getSlice<{
    contextWindowTokens?: number;
    run?: { maxModelCalls?: number };
  }>("windowPolicy");
  const usage = ctx.store.getSlice<{ inputTokens?: number }>("usageTotals");
  const verifyFails = ctx.store.getSlice<number>("verifyCommandFailures") ?? 0;
  const errorCounts = ctx.store.getSlice<number[]>("verifyErrorCounts") ?? [];
  const tripwire = evaluatePromotionTripwires({
    planningDepth: decision?.planningDepth,
    distinctFilesEdited: files.length,
    verifyCommandFailures: verifyFails,
    verifyErrorCounts: errorCounts,
    modelCalls: input.modelCalls,
    fastPathSoftCap: windowPolicy?.run?.maxModelCalls ?? 64,
    contextTokens: usage?.inputTokens ?? 0,
    contextWindowTokens: windowPolicy?.contextWindowTokens ?? 0,
    finishAttemptedWithFailedVerify: Boolean(
      input.finishAttempted &&
        ctx.store.getSlice<TaskList>("taskList")?.items.some(
          (item) => item.settleOn === "verify" && item.status !== "done",
        ),
    ),
  });
  const request =
    pending ??
    (tripwire.fire
      ? {
          band: (ctx.store.getSlice<TaskSizeState>("taskSize")?.band === "medium"
            ? "large"
            : "medium") as PromotionRequest["band"],
          source: "tripwire" as const,
          reason: tripwire.reason ?? "tripwire",
        }
      : undefined);
  if (!request) return [];
  const promoted = await promoteToInternalPlan(ctx, request);
  return promoted.reasonCodes;
}
