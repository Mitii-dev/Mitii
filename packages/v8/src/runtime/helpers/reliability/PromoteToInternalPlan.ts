/**
 * One shared promotion handler: raise size, survey, draft internal, continue.
 * Fast→internal at most once, then at most one medium→large replan.
 */

import { executeMutatePlate } from "../../../modules/decision-policy";
import type { PlanArtifact } from "../../../modules/planning";
import type { TaskList } from "../../../modules/task-list";
import type { RuntimeDecisionSketch } from "../../flow/steps/5-Decide";
import { planPipeline } from "../../flow/steps/7-PlanPipeline";
import { gatesAfterPlan } from "../../flow/steps/8-GatesAfterPlan";
import type { StepContext } from "../../flow/steps/StepContext";
import { isFastPathDesk } from "../plan/SeedFastPathDesk";
import { materializeExecutionDesk } from "../plan/MaterializeExecutionDesk";
import { narrowExecuteToPlanTargets } from "../replate/NarrowExecuteToPlanTargets";
import {
  raiseTaskSize,
  type TaskSizeBand,
  type TaskSizeSource,
  type TaskSizeState,
} from "./RunReliability";

export interface PromotionRequest {
  band: TaskSizeBand;
  source: TaskSizeSource;
  reason: string;
}

export async function promoteToInternalPlan(
  ctx: StepContext,
  request: PromotionRequest,
): Promise<{ ok: boolean; reasonCodes: string[] }> {
  const reasonCodes: string[] = [];
  const count = ctx.store.getSlice<number>("promotionCount") ?? 0;
  const current = ctx.store.getSlice<TaskSizeState>("taskSize");
  if (!current) {
    return { ok: false, reasonCodes: ["promotion_missing_task_size"] };
  }
  if (current.band === "small" && count >= 1) {
    return { ok: false, reasonCodes: ["promotion_fast_already_used"] };
  }
  if (current.band === "medium" && count >= 2) {
    return { ok: false, reasonCodes: ["promotion_replan_already_used"] };
  }
  if (count >= 2) {
    return { ok: false, reasonCodes: ["promotion_limit_reached"] };
  }

  const raised = raiseTaskSize(current, request.band, request.source, request.reason);
  if (!raised) {
    return { ok: false, reasonCodes: ["promotion_not_an_upsize"] };
  }
  ctx.store.setSlice("taskSize", raised);
  ctx.store.setSlice("promotionCount", count + 1);
  ctx.store.setSlice("promotionRequest", undefined);

  const prior = ctx.store.getSlice<RuntimeDecisionSketch>("decision");
  if (!prior) {
    return { ok: false, reasonCodes: ["promotion_missing_decision"] };
  }
  const existingPlan = ctx.store.getSlice<PlanArtifact>("planArtifact");
  const decision: RuntimeDecisionSketch = {
    ...prior,
    plateId: executeMutatePlate.id,
    planningDepth: "internal",
    planGate: "none",
    route: "execute",
    grantProfile: executeMutatePlate.grantProfile,
    reasonCodes: [
      ...prior.reasonCodes,
      "promoted_to_internal_plan",
      ...(existingPlan ? ["promotion_kept_approved_plan"] : []),
    ],
  };
  ctx.store.setSlice("decision", decision);

  if (existingPlan) {
    const narrowed = narrowExecuteToPlanTargets({
      decision,
      plan: existingPlan,
    });
    ctx.store.setSlice("decision", narrowed.decision);
    reasonCodes.push(...narrowed.reasonCodes, "promotion_kept_approved_plan");
    const currentDesk = ctx.store.getSlice<TaskList>("taskList");
    const desk = materializeExecutionDesk({
      plan: existingPlan,
      current: isFastPathDesk(currentDesk) ? undefined : currentDesk,
    });
    if (desk.taskList) ctx.store.setSlice("taskList", desk.taskList);
    reasonCodes.push(...desk.reasonCodes);
    return { ok: true, reasonCodes };
  }

  ctx.store.setSlice("planArtifact", undefined);

  const plan = await planPipeline(ctx);
  const gate = await gatesAfterPlan(ctx);
  reasonCodes.push(...plan.reasonCodes, "promoted_to_internal_plan");
  if (gate?.status === "suspended") {
    return { ok: false, reasonCodes: [...reasonCodes, ...gate.reasonCodes] };
  }

  const artifact = ctx.store.getSlice<PlanArtifact>("planArtifact");
  if (artifact) {
    const narrowed = narrowExecuteToPlanTargets({ decision, plan: artifact });
    ctx.store.setSlice("decision", narrowed.decision);
    reasonCodes.push(...narrowed.reasonCodes);
    const currentDesk = ctx.store.getSlice<TaskList>("taskList");
    const desk = materializeExecutionDesk({
      plan: artifact,
      current: isFastPathDesk(currentDesk) ? undefined : currentDesk,
    });
    if (desk.taskList) ctx.store.setSlice("taskList", desk.taskList);
    reasonCodes.push(...desk.reasonCodes);
  }
  return { ok: true, reasonCodes };
}
