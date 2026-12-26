/**
 * Expand draft Change steps into Phase 1–N plan phases when the draft
 * already names phases (intent / mermaid) instead of flattening into one
 * Change bucket.
 */

import type { DiscoveredPlanStep, PlanPhase, PlanStep } from "../contracts";
import { DEFAULT_MAX_PLAN_PHASES } from "../defaults";
import { PLANNING_WORKING_SET_POLICY } from "../rules";
import { draftDeclaredVerifyFields } from "./draftDeclaredVerifyFields";
import { fitPlanPhasesToLimit } from "./fitPlanPhasesToLimit";

const PHASE_INTENT =
  /^phase\s*(\d+)\s*[—:\-–]\s*(.+)$/i;
const PHASE_MERMAID =
  /phase\s*(\d+)\s*[—:\-–:]?\s*([^\]\n|]+)/gi;

export type MaterializedDraftPhases = {
  phases: PlanPhase[];
};

/**
 * When Change intents (or flowMermaid) name Phase 1..N, emit real phases
 * instead of a single Change bucket. Always appends Verify last when
 * verify steps exist. Returns undefined when only one change group would
 * result (caller keeps Change|Verify skeleton).
 */
export function materializeDraftPhases(params: {
  changeSteps: readonly DiscoveredPlanStep[];
  verifySteps: readonly DiscoveredPlanStep[];
  flowMermaid?: string;
  fallbackRisk?: PlanStep["riskLevel"];
}): MaterializedDraftPhases | undefined {
  const changes = params.changeSteps.filter((step) => step.intent.trim());
  if (changes.length === 0) {
    return undefined;
  }

  const groups = groupChangeStepsByPhase({
    steps: changes,
    flowMermaid: params.flowMermaid,
  });
  if (groups.length < 2) {
    return undefined;
  }

  const risk = params.fallbackRisk ?? "low";
  const stepLimit = PLANNING_WORKING_SET_POLICY.maxBatchesOnPlan;

  const phases: PlanPhase[] = groups.map((group, index) => {
    const id = `phase-${index + 1}`;
    const prevId = index > 0 ? `phase-${index}` : undefined;
    return {
      id,
      name: group.label,
      purpose: `Phase ${group.index}: ${group.label}`,
      dependencies: prevId ? [prevId] : [],
      successCriteria: [
        `Phase ${group.index} (${group.label}) outcomes met`,
      ],
      steps: group.steps.slice(0, stepLimit).map((entry, stepIndex) =>
        toPlanStep({
          phaseId: id,
          entry,
          index: stepIndex,
          risk,
        }),
      ),
    };
  });

  if (params.verifySteps.length > 0) {
    const lastChangeId = phases[phases.length - 1]?.id ?? "phase-1";
    phases.push({
      id: "phase-verify",
      name: "Verify",
      purpose: "Prove the change with observed commands",
      dependencies: [lastChangeId],
      successCriteria: ["Each declared verify step met its expected result"],
      steps: params.verifySteps.slice(0, stepLimit).map((entry, stepIndex) =>
        toPlanStep({
          phaseId: "phase-verify",
          entry,
          index: stepIndex,
          risk,
        }),
      ),
    });
  }

  return { phases: fitPlanPhasesToLimit(phases, DEFAULT_MAX_PLAN_PHASES) };
}

type PhaseGroup = {
  index: number;
  label: string;
  steps: DiscoveredPlanStep[];
};

function groupChangeStepsByPhase(params: {
  steps: readonly DiscoveredPlanStep[];
  flowMermaid?: string;
}): PhaseGroup[] {
  const byIndex = new Map<number, PhaseGroup>();
  const unnumbered: DiscoveredPlanStep[] = [];

  for (const step of params.steps) {
    const parsed = parsePhaseFromIntent(step.intent);
    if (!parsed) {
      unnumbered.push(step);
      continue;
    }
    const existing = byIndex.get(parsed.index);
    if (existing) {
      existing.steps.push(step);
      if (existing.label.length < parsed.label.length) {
        existing.label = parsed.label;
      }
    } else {
      byIndex.set(parsed.index, {
        index: parsed.index,
        label: parsed.label,
        steps: [step],
      });
    }
  }

  if (byIndex.size >= 2) {
    // Attach unnumbered steps to the lowest-index phase (usually inventory).
    if (unnumbered.length > 0) {
      const first = [...byIndex.values()].sort((a, b) => a.index - b.index)[0]!;
      first.steps.push(...unnumbered);
    }
    return [...byIndex.values()].sort((a, b) => a.index - b.index);
  }

  // Fallback: partition by mermaid Phase N labels when intents omit them.
  const mermaidLabels = extractMermaidPhaseLabels(params.flowMermaid);
  if (mermaidLabels.length >= 2 && params.steps.length >= 2) {
    return partitionIntoLabeledGroups(params.steps, mermaidLabels);
  }

  if (byIndex.size === 1 && unnumbered.length === 0) {
    return [...byIndex.values()];
  }

  return [];
}

function parsePhaseFromIntent(
  intent: string,
): { index: number; label: string } | undefined {
  const stripped = intent.trim().replace(/^outline\s*[—:\-–]\s*/i, "");
  const match = stripped.match(PHASE_INTENT);
  if (!match) return undefined;
  const index = Number(match[1]);
  if (!Number.isFinite(index) || index < 1) return undefined;
  const label = stripPhasePrefix(match[2]!.trim()).slice(0, 120);
  if (label.length === 0) return undefined;
  return { index, label };
}

function extractMermaidPhaseLabels(flowMermaid?: string): string[] {
  if (!flowMermaid || flowMermaid.trim().length === 0) return [];
  const found = new Map<number, string>();
  for (const match of flowMermaid.matchAll(PHASE_MERMAID)) {
    const index = Number(match[1]);
    if (!Number.isFinite(index) || index < 1) continue;
    const label = stripPhasePrefix(match[2]!.trim())
      .replace(/[\[\]"]/g, "")
      .slice(0, 120);
    if (label.length === 0) continue;
    if (!found.has(index) || (found.get(index)?.length ?? 0) < label.length) {
      found.set(index, label);
    }
  }
  return [...found.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, label]) => label);
}

function partitionIntoLabeledGroups(
  steps: readonly DiscoveredPlanStep[],
  labels: string[],
): PhaseGroup[] {
  const n = labels.length;
  const size = Math.ceil(steps.length / n);
  const groups: PhaseGroup[] = [];
  for (let i = 0; i < n; i += 1) {
    const chunk = steps.slice(i * size, (i + 1) * size);
    if (chunk.length === 0) continue;
    groups.push({
      index: i + 1,
      label: labels[i]!,
      steps: [...chunk],
    });
  }
  return groups;
}

function stripPhasePrefix(label: string): string {
  return label.replace(/^phase\s*\d+\s*[—:\-–]?\s*/i, "").trim();
}

function toPlanStep(params: {
  phaseId: string;
  entry: DiscoveredPlanStep;
  index: number;
  risk: PlanStep["riskLevel"];
}): PlanStep {
  const verifyPhase = params.phaseId === "phase-verify";
  return {
    id: `${params.phaseId}-draft-${params.index + 1}`.slice(0, 64),
    intent: params.entry.intent,
    actionSummary: params.entry.actionSummary,
    targetRefs: [...params.entry.targetRefs],
    expectedOutcome: params.entry.expectedOutcome,
    riskLevel: params.risk,
    ...(verifyPhase
      ? { write: [] }
      : params.entry.write !== undefined
        ? { write: [...params.entry.write] }
        : {}),
    ...(params.entry.mustRead && params.entry.mustRead.length > 0
      ? { mustRead: [...params.entry.mustRead] }
      : {}),
    ...draftDeclaredVerifyFields(params.entry),
    ...(typeof params.entry.retrySafe === "boolean"
      ? { retrySafe: params.entry.retrySafe }
      : {}),
  };
}
