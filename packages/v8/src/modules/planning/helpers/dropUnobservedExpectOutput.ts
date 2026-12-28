import type { PlanArtifact, PlanStep, PlanningParsedInput } from "../contracts";
import { isVerifyPhase } from "./dropUnsoundPlanVerification";

export type DropUnobservedExpectOutputResult = {
  plan: PlanArtifact;
  /** Verify commands whose `expectOutput` was removed. */
  dropped: string[];
};

/**
 * Keep a step's `expectOutput` only when that text is grounded: seen in real
 * output or files (recorded command runs, build evidence, discovery excerpts
 * and facts, repository notes), written by a Change step of this plan, or
 * stated by the user. Otherwise drop it and keep the exit code as the proof.
 */
export function dropUnobservedExpectOutput(
  plan: PlanArtifact,
  input: PlanningParsedInput,
): DropUnobservedExpectOutputResult {
  const observed = normalize(observedCorpus(input));
  const written = normalize(changeStepCorpus(plan));
  const stated = normalize(input.query);
  const dropped: string[] = [];
  const phases = plan.phases.map((phase) => ({
    ...phase,
    steps: phase.steps.map((step) => {
      const expected = step.expectOutput?.trim();
      if (!expected) return step;
      const needle = normalize(stripQuotes(expected));
      if (
        needle.length > 0 &&
        (observed.includes(needle) || written.includes(needle) || stated.includes(needle))
      ) {
        return step;
      }
      dropped.push(step.verification?.trim() || step.id);
      return withoutExpectOutput(step);
    }),
  }));
  return dropped.length === 0 ? { plan, dropped } : { plan: { ...plan, phases }, dropped };
}

/** True when a Change step of the plan says it writes this text. */
export function expectOutputWrittenByPlan(plan: PlanArtifact, text: string): boolean {
  const needle = normalize(stripQuotes(text.trim()));
  return needle.length > 0 && normalize(changeStepCorpus(plan)).includes(needle);
}

/**
 * Remove `expectOutput` from every step whose verify command satisfies
 * `matches`; the exit code stays the proof.
 */
export function dropPlanExpectOutputFor(
  plan: PlanArtifact,
  matches: (verification: string) => boolean,
): PlanArtifact {
  return {
    ...plan,
    phases: plan.phases.map((phase) => ({
      ...phase,
      steps: phase.steps.map((step) => {
        const command = step.verification?.trim();
        return command && step.expectOutput && matches(command)
          ? withoutExpectOutput(step)
          : step;
      }),
    })),
  };
}

function withoutExpectOutput(step: PlanStep): PlanStep {
  const { expectOutput: _expectOutput, ...rest } = step;
  return rest;
}

function observedCorpus(input: PlanningParsedInput): string {
  const parts: string[] = [];
  for (const run of input.observedCommandOutputs ?? []) parts.push(run.output);
  if (input.buildEvidence) {
    parts.push(input.buildEvidence.summary);
    for (const item of input.buildEvidence.diagnostics ?? []) parts.push(JSON.stringify(item));
  }
  const brief = input.discoveryBrief;
  for (const file of brief?.filesRead ?? []) if (file.excerpt) parts.push(file.excerpt);
  parts.push(...(brief?.observedFacts ?? []));
  parts.push(...(input.contextNotes ?? []));
  return parts.join("\n");
}

/** What Change steps say they write; outcomes are claims, so they don't count. */
function changeStepCorpus(plan: PlanArtifact): string {
  const parts: string[] = [];
  for (const phase of plan.phases) {
    if (isVerifyPhase(phase)) continue;
    for (const step of phase.steps) {
      const writes = (step.write?.length ?? 0) > 0 || step.targetRefs.length > 0;
      if (!writes) continue;
      parts.push(step.intent, step.actionSummary);
    }
  }
  return parts.join("\n");
}

function stripQuotes(text: string): string {
  return text.replace(/^["'`]+|["'`]+$/g, "");
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}
