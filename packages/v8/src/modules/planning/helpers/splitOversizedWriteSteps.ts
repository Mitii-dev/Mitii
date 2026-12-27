import type { PlanArtifact, PlanPhase, PlanStep } from "../contracts";
import { DEFAULT_MAX_STEPS_PER_PHASE } from "../defaults";
import { PLAN_STEP_PATH_LIMITS } from "../rules";

export type SplitOversizedWriteStepsOptions = {
  /** Writes per step. Defaults to the plan step write limit. */
  writeLimit?: number;
  /** Steps per phase before overflow moves into "(continued)" phases. */
  stepsPerPhase?: number;
  /**
   * Move steps past `stepsPerPhase` into following "(continued)" phases.
   * Off when the plan is already executing and its phase list is fixed.
   */
  overflowPhases?: boolean;
};

/**
 * Keep every path a step must write. A step whose write list (or, without
 * `write`, its targetRefs) exceeds the per-step limit becomes consecutive
 * "(part k/n)" steps of the same phase. Verify phases never write, so they
 * are left alone.
 */
export function splitOversizedWriteSteps(
  plan: PlanArtifact,
  options: SplitOversizedWriteStepsOptions = {},
): PlanArtifact {
  const writeLimit = options.writeLimit ?? PLAN_STEP_PATH_LIMITS.write;
  const stepsPerPhase = options.stepsPerPhase ?? DEFAULT_MAX_STEPS_PER_PHASE;
  let changed = false;
  const phases: PlanPhase[] = [];
  const renamedDependency = new Map<string, string>();

  for (const phase of plan.phases) {
    if (isVerifyPhase(phase)) {
      phases.push(remapDependencies(phase, renamedDependency));
      continue;
    }
    const steps = phase.steps.flatMap((step) =>
      splitOversizedWriteStep(step, writeLimit),
    );
    if (steps.length === phase.steps.length) {
      phases.push(remapDependencies(phase, renamedDependency));
      continue;
    }
    changed = true;
    const pages =
      options.overflowPhases && steps.length > stepsPerPhase
        ? paginatePhase({ ...phase, steps }, stepsPerPhase)
        : [{ ...phase, steps }];
    const remapped = pages.map((page) => remapDependencies(page, renamedDependency));
    phases.push(...remapped);
    const last = remapped[remapped.length - 1]!;
    if (last.id !== phase.id) renamedDependency.set(phase.id, last.id);
  }

  return changed ? { ...plan, phases } : plan;
}

/** One step as consecutive "(part k/n)" steps when its writes exceed the limit. */
export function splitOversizedWriteStep(
  step: PlanStep,
  writeLimit: number = PLAN_STEP_PATH_LIMITS.write,
): PlanStep[] {
  const explicitWrite = step.write !== undefined;
  const writes = explicitWrite ? step.write! : step.targetRefs;
  if (writes.length <= writeLimit) return [step];

  const chunks: string[][] = [];
  for (let index = 0; index < writes.length; index += writeLimit) {
    chunks.push(writes.slice(index, index + writeLimit));
  }
  const writeSet = new Set(writes);
  const scope = step.targetRefs.filter((path) => !writeSet.has(path));
  const total = chunks.length;

  return chunks.map((chunk, index) => {
    const part = index + 1;
    const last = part === total;
    const next: PlanStep = {
      ...step,
      id: partId(step.id, part),
      intent: withSuffix(step.intent, ` (part ${part}/${total})`, 1_000),
      actionSummary: withSuffix(
        step.actionSummary,
        `\nPart ${part}/${total} writes: ${chunk.join(", ")}`,
        4_000,
      ),
      targetRefs: unique([...chunk, ...scope]).slice(
        0,
        PLAN_STEP_PATH_LIMITS.targetRefs,
      ),
      ...(explicitWrite ? { write: chunk } : {}),
    };
    // The step's own check runs once, after its last part.
    if (!last) {
      delete next.verification;
      delete next.expectedExit;
      delete next.expectOutput;
    }
    return next;
  });
}

function paginatePhase(phase: PlanPhase, stepsPerPhase: number): PlanPhase[] {
  const pages: PlanPhase[] = [];
  for (let index = 0; index < phase.steps.length; index += stepsPerPhase) {
    const page = pages.length;
    const previous = pages[page - 1];
    const steps = phase.steps.slice(index, index + stepsPerPhase);
    const lastPage = index + stepsPerPhase >= phase.steps.length;
    if (page === 0) {
      pages.push({ ...phase, steps, successCriteria: lastPage ? phase.successCriteria : [] });
      continue;
    }
    const suffix = page === 1 ? " (continued)" : ` (continued ${page})`;
    pages.push({
      ...phase,
      id: suffixed(phase.id, `-cont-${page}`),
      name: `${phase.name.slice(0, 120 - suffix.length)}${suffix}`,
      steps,
      dependencies: [previous!.id],
      successCriteria: lastPage ? phase.successCriteria : [],
    });
  }
  return pages;
}

function remapDependencies(
  phase: PlanPhase,
  renamed: ReadonlyMap<string, string>,
): PlanPhase {
  if (renamed.size === 0) return phase;
  if (!phase.dependencies.some((id) => renamed.has(id))) return phase;
  return {
    ...phase,
    dependencies: unique(phase.dependencies.map((id) => renamed.get(id) ?? id)),
  };
}

function isVerifyPhase(phase: PlanPhase): boolean {
  return phase.id === "phase-verify" || /^verify\b/i.test(phase.name.trim());
}

function partId(id: string, part: number): string {
  return suffixed(id, `-p${part}`);
}

function suffixed(id: string, suffix: string): string {
  return `${id.slice(0, Math.max(1, 64 - suffix.length))}${suffix}`;
}

function withSuffix(value: string, suffix: string, max: number): string {
  if (suffix.length >= max) return suffix.slice(0, max);
  return `${value.slice(0, max - suffix.length)}${suffix}`;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
