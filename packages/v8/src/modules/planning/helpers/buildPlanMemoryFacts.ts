import type { DiscoveryBrief, PlanArtifact } from "../contracts";

export type PlanMemoryFact = {
  title: string;
  content: string;
  files: string[];
  tags: string[];
};

/**
 * Durable plan facts for later planning and execution recall.
 */
export function buildPlanMemoryFacts(
  plan: PlanArtifact,
  brief: DiscoveryBrief | undefined,
): PlanMemoryFact[] {
  const facts: PlanMemoryFact[] = [];
  const files = [
    ...new Set([
      ...(brief?.filesRead ?? []).map((file) => file.path),
      ...plan.phases.flatMap((phase) =>
        phase.steps.flatMap((step) => step.targetRefs),
      ),
    ]),
  ].slice(0, 16);
  const push = (title: string, content: string) => {
    const text = content.trim().slice(0, 500);
    if (!text || facts.length >= 24) return;
    facts.push({
      title: title.slice(0, 80),
      content: `plan_evidence: ${text}`,
      files,
      tags: ["plan_evidence", "planning"],
    });
  };

  push("plan objective", plan.objective);
  const observed = [...(brief?.observedFacts ?? [])];
  const priority = observed.filter((fact) =>
    /(?:\b(?:id|runId)=| sample: |Observed \d+ case records|Inventory | behavior: |Listed |Observed tests:)/.test(
      fact,
    ),
  );
  for (const fact of priority) push("observed fact", fact);
  for (const finding of plan.findings ?? []) {
    push("plan finding", finding);
  }
  for (const rule of plan.rules ?? []) {
    push("plan rule", rule);
  }
  for (const phase of plan.phases) {
    for (const step of phase.steps) {
      if (step.targetRefs.length > 0) {
        push("plan write", `${step.intent}: ${step.targetRefs.join(", ")}`);
      }
      if (step.mustRead && step.mustRead.length > 0) {
        push("plan read", step.mustRead.join(", "));
      }
    }
  }
  for (const command of plan.verification.commands) {
    push("plan command", command);
  }
  if (plan.outputShape) push("plan output shape", plan.outputShape.slice(0, 400));
  for (const fact of observed) {
    if (priority.includes(fact) || /declares script /.test(fact)) continue;
    push("observed fact", fact);
  }
  for (const fact of observed) {
    if (/declares script /.test(fact)) push("observed fact", fact);
  }
  return facts;
}
