import { applyGate, evaluateGates } from "../../helpers/gates";
import type { ApplyGateResult } from "../../helpers/gates";
import {
  amendMessageWithClarification,
  buildEarlyDecideClarificationPayload,
  clarifyCapReached,
  persistClarificationGatePayload,
  recommendedClarificationLabel,
} from "../../helpers/clarification";
import type { TaskDirectionAssessment } from "../../contracts/assess/TaskDirectionAssessment";
import { decide, type RuntimeDecisionSketch } from "./5-Decide";
import type { StepContext } from "./StepContext";

/**
 * Step 6 — gates after decide (clarify suspend, etc.).
 */
export async function gatesAfterDecide(
  ctx: StepContext,
): Promise<ApplyGateResult | undefined> {
  const decision = ctx.store.getSlice<RuntimeDecisionSketch>("decision");
  if (!decision) return undefined;

  const verdict = evaluateGates("after_decide", {
    runId: ctx.store.getStore().runId,
    mode: ctx.mode,
    route: decision.route,
    runDisposition: decision.runDisposition,
  });

  if (!verdict) return undefined;

  const assessment = ctx.store.getSlice<TaskDirectionAssessment>("assessment");
  const card = buildEarlyDecideClarificationPayload(
    assessment,
    decision.rationale,
  );

  if (clarifyCapReached(ctx.store)) {
    assumeRecommendedAndRedecide(ctx, card);
    return undefined;
  }

  const result = await applyGate(
    verdict,
    {
      runId: ctx.store.getStore().runId,
      requestId: ctx.input.runId ?? ctx.store.getStore().runId,
    },
    {
      checkpointStore: ctx.deps?.checkpointStore,
      storeSnapshot: ctx.store.snapshot(),
    },
  );
  const enriched: ApplyGateResult = {
    ...result,
    payload: {
      ...result.payload,
      ...persistClarificationGatePayload({
        store: ctx.store,
        origin: "early_decide",
        payload: card,
      }),
    },
  };
  ctx.store.setSlice("lastGate", enriched);
  return enriched;
}

function assumeRecommendedAndRedecide(
  ctx: StepContext,
  card: ReturnType<typeof buildEarlyDecideClarificationPayload>,
): void {
  const label = recommendedClarificationLabel(card);
  ctx.input.message = amendMessageWithClarification(ctx.input.message, label);
  const assessment = ctx.store.getSlice<TaskDirectionAssessment>("assessment");
  if (assessment) {
    ctx.store.setSlice("assessment", {
      ...assessment,
      askUserSuggested: false,
      askUser: false,
      assumptionsMade: [
        ...assessment.assumptionsMade,
        `clarify_cap_assumed:${label}`,
      ],
    });
  }
  decide(ctx);
}
