/**
 * Merge a newly drafted plan into a prior Plan-mode artifact so follow-up
 * prompts add work instead of replacing the whole plan.
 */

import type { PlanArtifact, PlanPhase, PlanStep } from "../contracts";
import { uniqueStrings } from "./draftPlanShared";

function stepKey(step: PlanStep): string {
  const targets = [...step.targetRefs]
    .map((t) => t.replace(/\\/g, "/").toLowerCase())
    .sort()
    .join("|");
  return `${step.intent.trim().toLowerCase()}::${targets}`;
}

function phaseKind(phase: PlanPhase): "change" | "verify" | "other" {
  const name = phase.name.toLowerCase();
  if (/verify|test|check|qa/.test(name)) return "verify";
  if (/change|implement|build|edit|fix/.test(name)) return "change";
  return "other";
}

function mergePhaseSteps(prior: PlanPhase, next: PlanPhase): PlanPhase {
  const seen = new Set(prior.steps.map(stepKey));
  const appended: PlanStep[] = [];
  for (const step of next.steps) {
    const key = stepKey(step);
    if (seen.has(key)) continue;
    seen.add(key);
    appended.push({
      ...step,
      id: `${prior.id}-merge-${appended.length + 1}`.slice(0, 64),
    });
  }
  return {
    ...prior,
    purpose: prior.purpose || next.purpose,
    successCriteria: uniqueStrings([
      ...prior.successCriteria,
      ...next.successCriteria,
    ]).slice(0, 12),
    steps: [...prior.steps, ...appended].slice(0, 24),
  };
}

/**
 * Keep prior phases; append non-duplicate steps from `next`. Prefer the newer
 * objective when it clearly extends the ask.
 */
export function mergePlanArtifacts(params: {
  prior: PlanArtifact;
  next: PlanArtifact;
  query?: string;
}): PlanArtifact {
  const { prior, next, query } = params;
  const byKind = new Map<string, PlanPhase>();
  for (const phase of prior.phases) {
    byKind.set(`${phaseKind(phase)}:${phase.id}`, phase);
  }

  const mergedPhases: PlanPhase[] = prior.phases.map((phase) => {
    const kind = phaseKind(phase);
    const counterpart = next.phases.find((p) => phaseKind(p) === kind);
    return counterpart ? mergePhaseSteps(phase, counterpart) : phase;
  });

  for (const phase of next.phases) {
    const kind = phaseKind(phase);
    const hasKind = mergedPhases.some((p) => phaseKind(p) === kind);
    if (!hasKind && kind !== "other") {
      mergedPhases.push({
        ...phase,
        id: `phase-merge-${mergedPhases.length + 1}`.slice(0, 64),
      });
    }
  }

  const queryTrim = query?.trim() ?? "";
  const objective =
    queryTrim.length > 0 &&
    !prior.objective.toLowerCase().includes(queryTrim.slice(0, 48).toLowerCase())
      ? `${prior.objective.trim()}\n\nAlso: ${queryTrim}`.slice(0, 2_000)
      : next.objective.trim().length > prior.objective.trim().length
        ? next.objective
        : prior.objective;

  return {
    ...prior,
    objective,
    findings: uniqueStrings([
      ...(prior.findings ?? []),
      ...(next.findings ?? []),
    ]).slice(0, 16),
    ...(next.proposedStructure?.trim()
      ? { proposedStructure: next.proposedStructure.trim().slice(0, 4_000) }
      : prior.proposedStructure?.trim()
        ? { proposedStructure: prior.proposedStructure.trim() }
        : {}),
    ...((next.rules?.length ?? 0) > 0 || (prior.rules?.length ?? 0) > 0
      ? {
          rules: uniqueStrings([
            ...(prior.rules ?? []),
            ...(next.rules ?? []),
          ]).slice(0, 16),
        }
      : {}),
    ...(next.outputShape?.trim()
      ? { outputShape: next.outputShape.trim().slice(0, 4_000) }
      : prior.outputShape?.trim()
        ? { outputShape: prior.outputShape.trim() }
        : {}),
    ...((next.outOfScope?.length ?? 0) > 0 || (prior.outOfScope?.length ?? 0) > 0
      ? {
          outOfScope: uniqueStrings([
            ...(prior.outOfScope ?? []),
            ...(next.outOfScope ?? []),
          ]).slice(0, 12),
        }
      : {}),
    ...(next.flowMermaid?.trim()
      ? { flowMermaid: next.flowMermaid.trim().slice(0, 4_000) }
      : prior.flowMermaid?.trim()
        ? { flowMermaid: prior.flowMermaid.trim() }
        : {}),
    verification: {
      checks: uniqueStrings([
        ...prior.verification.checks,
        ...next.verification.checks,
      ]).slice(0, 20),
      manualQa: uniqueStrings([
        ...prior.verification.manualQa,
        ...next.verification.manualQa,
      ]).slice(0, 12),
      commands: uniqueStrings([
        ...prior.verification.commands,
        ...next.verification.commands,
      ]).slice(0, 12),
    },
    assumptions: uniqueStrings([
      ...prior.assumptions,
      ...next.assumptions,
    ]).slice(0, 16),
    openQuestions: uniqueStrings([
      ...prior.openQuestions,
      ...next.openQuestions,
    ]).slice(0, 8),
    constraints: uniqueStrings([
      ...prior.constraints,
      ...next.constraints,
    ]).slice(0, 16),
    phases: mergedPhases,
    processHintsApplied: uniqueStrings([
      ...prior.processHintsApplied,
      ...next.processHintsApplied,
      "plan_merged_from_prior",
    ]),
    ...(next.discoveryReadiness
      ? { discoveryReadiness: next.discoveryReadiness }
      : prior.discoveryReadiness
        ? { discoveryReadiness: prior.discoveryReadiness }
        : {}),
  };
}
