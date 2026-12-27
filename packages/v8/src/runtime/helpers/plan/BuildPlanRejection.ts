import {
  PLAN_REJECTION_QUALITY_CODES_MAX,
  planRejectionSchema,
  type PlanRejection,
} from "../../contracts/host/output/RunEventDiagnostics";
import { countConcretePlanSteps, type HollowPlanStep } from "./RejectHollowPlan";

const PASSING_QUALITY_CODE = /_(?:passed|ok)$/;

/** Store slice holding the rejection the single internal replan must answer. */
export const PLAN_HOLLOW_REJECTION_SLICE = "planHollowRejection";

/**
 * Why the plan gate refused a drafted plan, or undefined when it passed.
 * Carried on `stage_completed` (`plan_ready`) and into the one replan prompt.
 */
export function buildPlanRejection(input: {
  hollowCheck: { ok: true } | { ok: false; reasonCode: string } | undefined;
  quality?: { ok: boolean; reasonCodes: readonly string[] };
  phases?: ReadonlyArray<{ steps?: readonly HollowPlanStep[] }>;
}): PlanRejection | undefined {
  if (!input.hollowCheck || input.hollowCheck.ok) return undefined;
  const qualityCodes =
    input.quality && !input.quality.ok
      ? input.quality.reasonCodes.filter((code) => !PASSING_QUALITY_CODE.test(code))
      : [];
  return planRejectionSchema.parse({
    reasonCode: input.hollowCheck.reasonCode.slice(0, 80),
    qualityCodes: qualityCodes
      .slice(0, PLAN_REJECTION_QUALITY_CODES_MAX)
      .map((code) => code.slice(0, 80)),
    concreteTargets: countConcretePlanSteps(input.phases),
  });
}
