/**
 * W8 / D16 — pure getPhase(n) mini-pack builder for execute prompts.
 * previousContext is deterministic (completed phase outcomes), not LLM paraphrase.
 */

import { z } from "zod";
import {
  PLAN_STEP_PATH_LIMITS,
  type PlanArtifact,
  type PlanPhase,
  type PlanStep,
} from "../../../modules/planning";
import {
  resolveActivePlanPhaseId,
  verificationStepsOwnedByPhase,
} from "../../../modules/task-list";
import type { CampaignState } from "../campaign/CampaignState";

export const PLAN_EXECUTION_PACK_SCHEMA_VERSION = 1 as const;

export const planExecutionPackSchema = z
  .object({
    schemaVersion: z.literal(PLAN_EXECUTION_PACK_SCHEMA_VERSION),
    phaseId: z.string().min(1).max(64),
    /** 1-based index for hosts. */
    phaseIndex: z.number().int().min(1).max(24),
    common: z
      .object({
        objective: z.string().min(1).max(1_000),
        constraints: z.array(z.string()).max(20),
        risks: z.array(z.string()).max(12),
        findings: z.array(z.string()).max(16).optional(),
        rules: z.array(z.string()).max(16).optional(),
        proposedStructure: z.string().max(4_000).optional(),
        outputShape: z.string().max(4_000).optional(),
        outOfScope: z.array(z.string()).max(12).optional(),
        rollback: z.string().max(1_000).optional(),
        readiness: z
          .object({
            progressPct: z.number(),
            status: z.string(),
          })
          .optional(),
      })
      .strict(),
    phase: z
      .object({
        id: z.string(),
        name: z.string(),
        purpose: z.string(),
        steps: z.array(
          z
            .object({
              id: z.string(),
              intent: z.string(),
              actionSummary: z.string(),
              targetRefs: z.array(z.string()),
              write: z.array(z.string()).max(PLAN_STEP_PATH_LIMITS.write).optional(),
              mustRead: z.array(z.string()).max(PLAN_STEP_PATH_LIMITS.mustRead).optional(),
              symbols: z.array(z.string()).max(8).optional(),
              expectedOutcome: z.string(),
              riskLevel: z.string(),
              likelyModify: z.array(z.string()).max(8).optional(),
              affected: z.array(z.string()).max(8).optional(),
              retrySafe: z.boolean().optional(),
              verification: z.string().optional(),
            })
            .strict(),
        ),
        successCriteria: z.array(z.string()),
        targetRefs: z.array(z.string()),
        verify: z.array(z.string()),
      })
      .strict(),
    previousContext: z
      .object({
        completedPhaseIds: z.array(z.string()),
        notes: z.array(z.string()),
        keyOutcomes: z.array(z.string()),
      })
      .strict(),
    mcpIds: z.array(z.string()).max(16),
    skillIds: z.array(z.string()).max(16),
    helpers: z.array(z.string()).max(16),
    fullPhaseIndex: z
      .array(
        z
          .object({
            id: z.string(),
            name: z.string(),
            status: z.enum(["pending", "active", "completed"]),
          })
          .strict(),
      )
      .max(24),
  })
  .strict();

export type PlanExecutionPack = z.infer<typeof planExecutionPackSchema>;

export type GetPhaseSelector = number | "active" | string;

/**
 * Build a phase mini-pack from plan + campaign pointer.
 * `n` is 1-based phase index, `"active"`, or an explicit phase id.
 */
export function getPhase(params: {
  plan: PlanArtifact;
  campaign?: CampaignState | null;
  n?: GetPhaseSelector;
  /** Optional extra completed outcomes from the notebook (deterministic). */
  completedOutcomes?: ReadonlyArray<{
    phaseId: string;
    notes?: readonly string[];
    keyOutcomes?: readonly string[];
  }>;
}): PlanExecutionPack | undefined {
  const phase = resolvePhase(params.plan, params.campaign, params.n ?? "active");
  if (!phase) return undefined;
  const phaseIndex =
    params.plan.phases.findIndex((entry) => entry.id === phase.id) + 1;
  if (phaseIndex < 1) return undefined;

  const completedPhaseIds = [
    ...new Set([
      ...(params.campaign?.completedPhaseIds ?? []),
      ...(params.completedOutcomes?.map((entry) => entry.phaseId) ?? []),
    ]),
  ].filter((id) => id !== phase.id);

  const previousContext = buildPreviousContext({
    plan: params.plan,
    completedPhaseIds,
    completedOutcomes: params.completedOutcomes,
  });

  const globalCaps = params.plan.capabilities;
  const phaseCaps = phase.capabilities;
  const skillIds = unique([
    ...(globalCaps?.skillIds ?? []),
    ...(phaseCaps?.skillIds ?? []),
  ]);
  const mcpIds = unique([
    ...(globalCaps?.mcpIds ?? []),
    ...(phaseCaps?.mcpIds ?? []),
  ]);
  const helpers = unique([
    ...(globalCaps?.helpers ?? []),
    ...(phaseCaps?.helpers ?? []),
  ]).slice(0, 16);

  const ownedVerify = verificationStepsOwnedByPhase(params.plan, phase.id);
  const packedSteps = [
    ...phase.steps,
    ...ownedVerify
      .map((entry) => entry.step)
      .filter((step) => !phase.steps.some((own) => own.id === step.id)),
  ];
  const targetRefs = unique(
    packedSteps.flatMap((step) => step.targetRefs),
  );
  const phaseIsVerify = /verif|test|check|qa/i.test(phase.name);
  const verify = unique([
    ...(phaseIsVerify
      ? [
          ...params.plan.verification.checks,
          ...params.plan.verification.commands,
          ...params.plan.verification.manualQa,
        ]
      : phase.successCriteria),
    ...packedSteps
      .map((step) => step.verification)
      .filter((value): value is string => Boolean(value)),
    ...ownedVerify.map((entry) => entry.step.intent),
  ]).slice(0, 12);

  const completedSet = new Set(completedPhaseIds);
  const fullPhaseIndex = params.plan.phases.map((entry) => ({
    id: entry.id,
    name: entry.name,
    status: (entry.id === phase.id
      ? "active"
      : completedSet.has(entry.id)
        ? "completed"
        : "pending") as "pending" | "active" | "completed",
  }));

  return planExecutionPackSchema.parse({
    schemaVersion: PLAN_EXECUTION_PACK_SCHEMA_VERSION,
    phaseId: phase.id,
    phaseIndex,
    common: {
      objective: params.plan.objective,
      constraints: [...params.plan.constraints],
      risks: params.plan.risks.slice(0, 8).map((risk) => risk.summary),
      ...(compactFindings(params.plan.findings).length > 0
        ? { findings: compactFindings(params.plan.findings) }
        : {}),
      ...(params.plan.rules && params.plan.rules.length > 0
        ? { rules: params.plan.rules.slice(0, 16) }
        : {}),
      ...(params.plan.proposedStructure
        ? { proposedStructure: params.plan.proposedStructure }
        : {}),
      ...(params.plan.outputShape ? { outputShape: params.plan.outputShape } : {}),
      ...(params.plan.outOfScope && params.plan.outOfScope.length > 0
        ? { outOfScope: params.plan.outOfScope.slice(0, 12) }
        : {}),
      ...(params.plan.rollback ? { rollback: params.plan.rollback } : {}),
      ...(params.plan.discoveryReadiness
        ? {
            readiness: {
              progressPct: params.plan.discoveryReadiness.progressPct,
              status: params.plan.discoveryReadiness.status,
            },
          }
        : {}),
    },
    phase: {
      id: phase.id,
      name: phase.name,
      purpose: phase.purpose,
      steps: packedSteps.map(compactStep),
      successCriteria: [...phase.successCriteria],
      targetRefs,
      verify,
    },
    previousContext,
    mcpIds,
    skillIds,
    helpers,
    fullPhaseIndex,
  });
}

function resolvePhase(
  plan: PlanArtifact,
  campaign: CampaignState | null | undefined,
  n: GetPhaseSelector,
): PlanPhase | undefined {
  const phases = Array.isArray(plan.phases) ? plan.phases : [];
  if (n === "active") {
    const id = campaign?.activePhaseId;
    if (id) {
      const pointed = phases.find((phase) => phase.id === id);
      if (pointed) return pointed;
    }
    const resolved = resolveActivePlanPhaseId(plan);
    if (resolved) return phases.find((phase) => phase.id === resolved);
    return phases[0];
  }
  if (typeof n === "number") {
    return phases[n - 1];
  }
  return phases.find((phase) => phase.id === n);
}

function buildPreviousContext(params: {
  plan: PlanArtifact;
  completedPhaseIds: readonly string[];
  completedOutcomes?: ReadonlyArray<{
    phaseId: string;
    notes?: readonly string[];
    keyOutcomes?: readonly string[];
  }>;
}): PlanExecutionPack["previousContext"] {
  const notes: string[] = [];
  const keyOutcomes: string[] = [];
  const done = new Set(params.completedPhaseIds);

  const notebookPhases = new Set<string>();
  for (const entry of params.completedOutcomes ?? []) {
    if (!done.has(entry.phaseId)) continue;
    const entryNotes = entry.notes ?? [];
    const entryOutcomes = entry.keyOutcomes ?? [];
    if (entryNotes.length === 0 && entryOutcomes.length === 0) continue;
    notebookPhases.add(entry.phaseId);
    notes.push(...entryNotes);
    keyOutcomes.push(...entryOutcomes);
  }
  for (const phase of params.plan.phases) {
    if (!done.has(phase.id) || notebookPhases.has(phase.id)) continue;
    notes.push(...phase.successCriteria.slice(0, 4));
    for (const step of phase.steps) {
      if (step.expectedOutcome) {
        keyOutcomes.push(`${phase.name}: ${step.expectedOutcome}`);
      }
    }
  }

  return {
    completedPhaseIds: [...params.completedPhaseIds],
    notes: unique(notes).slice(0, 12),
    keyOutcomes: unique(keyOutcomes).slice(0, 12),
  };
}

function compactStep(step: PlanStep) {
  return {
    id: step.id,
    intent: step.intent,
    actionSummary: step.actionSummary,
    targetRefs: [...step.targetRefs],
    ...(step.write !== undefined ? { write: [...step.write] } : {}),
    ...(step.mustRead && step.mustRead.length > 0
      ? { mustRead: [...step.mustRead] }
      : {}),
    ...(step.symbols && step.symbols.length > 0
      ? { symbols: [...step.symbols] }
      : {}),
    expectedOutcome: step.expectedOutcome,
    riskLevel: step.riskLevel,
    ...(step.likelyModify && step.likelyModify.length > 0
      ? { likelyModify: [...step.likelyModify] }
      : {}),
    ...(step.affected && step.affected.length > 0
      ? { affected: [...step.affected] }
      : {}),
    ...(step.retrySafe !== undefined ? { retrySafe: step.retrySafe } : {}),
    ...(step.verification ? { verification: step.verification } : {}),
  };
}

/** Keep current-state findings and drop raw sample dumps. */
function compactFindings(findings: readonly string[] | undefined): string[] {
  return (findings ?? [])
    .map((finding) => finding.trim())
    .filter((finding) => {
      if (!finding) return false;
      if (/^sample\b/i.test(finding)) return false;
      if (/\bsample:\s/i.test(finding)) return false;
      if (
        /(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|composer\.lock|Cargo\.lock)\b/i.test(
          finding,
        )
      ) {
        return false;
      }
      if (/^[^\s]+\s+(?:id|runId|name|slug|key)=/.test(finding)) return false;
      if (finding.includes("\n")) return false;
      if (/^\s*[\[{]/.test(finding)) return false;
      return true;
    })
    .slice(0, 8);
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export { serializePlanExecutionPack } from "./SerializePlanExecutionPack";
