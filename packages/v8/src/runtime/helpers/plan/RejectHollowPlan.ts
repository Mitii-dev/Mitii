/**
 * Thin anti-junk gate for plan artifacts already validated by modules/planning.
 * Rejects empty / title-only / generic three-phase skeletons. A step is
 * concrete when it names a file or symbol, a write target, or a
 * package-manager command that changes the workspace.
 */
import { isConcretePlanStep, type ConcretePlanStepShape } from "../../../modules/planning";

export type HollowPlanStep = ConcretePlanStepShape;

/** Steps that name concrete work (see `isConcretePlanStep`). */
export function countConcretePlanSteps(
  phases: ReadonlyArray<{ steps?: readonly HollowPlanStep[] }> | undefined,
): number {
  return (phases ?? [])
    .flatMap((phase) => phase.steps ?? [])
    .filter((step) => step && typeof step === "object" && isConcretePlanStep(step)).length;
}

function stepText(step: HollowPlanStep): string {
  return `${step.intent ?? ""} ${step.actionSummary ?? ""}`;
}

export function rejectHollowPlan(plan: {
  phases?: Array<{
    name?: string;
    steps?: HollowPlanStep[];
  }>;
  title?: string;
  openQuestions?: readonly string[];
}): { ok: true } | { ok: false; reasonCode: string } {
  const phases = plan.phases ?? [];
  if (phases.length === 0) {
    return { ok: false, reasonCode: "plan_hollow_no_phases" };
  }

  const title = (plan.title ?? "").trim();
  if (title.length > 0 && phases.length === 1) {
    const only = phases[0];
    const steps = only?.steps ?? [];
    if (steps.length === 0 && !(only?.name && only.name.trim().length > 0)) {
      return { ok: false, reasonCode: "plan_hollow_title_only" };
    }
  }

  const allSteps = phases.flatMap((p) => p.steps ?? []);
  if (allSteps.length === 0) {
    return { ok: false, reasonCode: "plan_hollow_no_steps" };
  }

  const names = phases.map((p) => (p.name ?? "").toLowerCase());
  const looksLikeGenericSkeleton =
    names.length >= 3 &&
    names.some((n) => /investigat|discover|explor/.test(n)) &&
    names.some((n) => /implement|change|fix|build/.test(n)) &&
    names.some((n) => /test|verif/.test(n)) &&
    allSteps.length <= 3;

  if (looksLikeGenericSkeleton) {
    return { ok: false, reasonCode: "plan_hollow_generic_skeleton" };
  }

  const openQuestions = (plan.openQuestions ?? []).filter(
    (question) => question.trim().length > 0,
  );
  const concreteTargets = countConcretePlanSteps(phases) > 0;
  if (openQuestions.length > 0 && !concreteTargets) {
    return { ok: false, reasonCode: "plan_hollow_open_questions" };
  }

  const genericChange = allSteps.every((step) => {
    if (!step || typeof step !== "object") return true;
    return /^(change|implement|update|fix)\b/i.test(stepText(step).trim()) && !concreteTargets;
  });
  if (genericChange && allSteps.length > 0 && !concreteTargets) {
    return { ok: false, reasonCode: "plan_hollow_generic_change" };
  }

  const unclearWithoutTargets =
    !concreteTargets &&
    allSteps.some((step) => {
      if (!step || typeof step !== "object") return false;
      return /\b(unclear|stated scope|as needed|appropriately|do the thing|fix it)\b/i.test(
        stepText(step),
      );
    });
  if (unclearWithoutTargets) {
    return { ok: false, reasonCode: "plan_hollow_no_concrete_targets" };
  }

  return { ok: true };
}
