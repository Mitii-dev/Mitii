/**
 * W8 / D16 — pure getPhase(n) mini-pack builder for execute prompts.
 * previousContext is deterministic (completed phase outcomes), not LLM paraphrase.
 */

import { z } from "zod";
import type { PlanArtifact, PlanPhase, PlanStep } from "../../../modules/planning";
import type { CampaignState } from "./CampaignState";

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
              mustRead: z.array(z.string()).max(8).optional(),
              symbols: z.array(z.string()).max(8).optional(),
              expectedOutcome: z.string(),
              riskLevel: z.string(),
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
    ...phase.successCriteria.slice(0, 4),
  ]).slice(0, 16);

  const targetRefs = unique(
    phase.steps.flatMap((step) => step.targetRefs),
  );
  const verify = unique([
    ...params.plan.verification.checks,
    ...params.plan.verification.commands,
    ...params.plan.verification.manualQa,
    ...phase.steps
      .map((step) => step.verification)
      .filter((value): value is string => Boolean(value)),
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
      ...(params.plan.findings && params.plan.findings.length > 0
        ? { findings: params.plan.findings.slice(0, 16) }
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
      steps: phase.steps.map(compactStep),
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

/** Prompt-safe pack text: active phase body full; other phases titles only. */
export function serializePlanExecutionPack(pack: PlanExecutionPack): string {
  const lines: string[] = [
    `## Execute pack — phase ${pack.phaseIndex}: ${pack.phase.name}`,
    `Objective: ${pack.common.objective}`,
  ];
  if (pack.common.constraints.length > 0) {
    lines.push(`Constraints: ${pack.common.constraints.join("; ")}`);
  }
  if (pack.common.risks.length > 0) {
    lines.push(`Risks: ${pack.common.risks.join("; ")}`);
  }
  if (pack.common.findings && pack.common.findings.length > 0) {
    lines.push("Findings:");
    for (const finding of pack.common.findings) lines.push(`- ${finding}`);
  }
  if (pack.common.rules && pack.common.rules.length > 0) {
    lines.push("Rules:");
    for (const rule of pack.common.rules) lines.push(`- ${rule}`);
  }
  if (pack.common.proposedStructure) {
    lines.push("Proposed structure:");
    lines.push(pack.common.proposedStructure);
  }
  if (pack.common.outputShape) {
    lines.push("Output shape:");
    lines.push(pack.common.outputShape);
  }
  if (pack.common.outOfScope && pack.common.outOfScope.length > 0) {
    lines.push(`Out of scope: ${pack.common.outOfScope.join("; ")}`);
  }
  if (pack.common.rollback) {
    lines.push(`Rollback: ${pack.common.rollback}`);
  }

  lines.push("Phase index:");
  for (const entry of pack.fullPhaseIndex) {
    const mark =
      entry.status === "active"
        ? "*"
        : entry.status === "completed"
          ? "x"
          : " ";
    lines.push(`- [${mark}] ${entry.name}`);
  }

  if (pack.previousContext.keyOutcomes.length > 0) {
    lines.push("Previous outcomes:");
    for (const outcome of pack.previousContext.keyOutcomes) {
      lines.push(`- ${outcome}`);
    }
  }

  lines.push(`### Active: ${pack.phase.name}`);
  lines.push(pack.phase.purpose);
  for (const [index, step] of pack.phase.steps.entries()) {
    lines.push(
      `${index + 1}. ${step.intent}: ${step.actionSummary}`,
    );
    if (step.targetRefs.length > 0) {
      lines.push(`   write: ${step.targetRefs.join(", ")}`);
    }
    if (step.mustRead && step.mustRead.length > 0) {
      lines.push(`   read: ${step.mustRead.join(", ")}`);
    }
    if (step.symbols && step.symbols.length > 0) {
      lines.push(`   symbols: ${step.symbols.join(", ")}`);
    }
    lines.push(`   Done when: ${step.expectedOutcome}`);
  }
  if (pack.phase.verify.length > 0) {
    lines.push(`Verify: ${pack.phase.verify.join("; ")}`);
  }
  if (pack.skillIds.length > 0 || pack.mcpIds.length > 0) {
    lines.push(
      `Capabilities: skills=${pack.skillIds.join(",") || "—"}; mcp=${pack.mcpIds.join(",") || "—"}`,
    );
  }
  if (pack.helpers.length > 0) {
    lines.push(`Helpers: ${pack.helpers.join("; ")}`);
  }
  return lines.join("\n");
}

function resolvePhase(
  plan: PlanArtifact,
  campaign: CampaignState | null | undefined,
  n: GetPhaseSelector,
): PlanPhase | undefined {
  const phases = Array.isArray(plan.phases) ? plan.phases : [];
  if (n === "active") {
    const id = campaign?.activePhaseId;
    if (id) return phases.find((phase) => phase.id === id);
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

  for (const phase of params.plan.phases) {
    if (!done.has(phase.id)) continue;
    notes.push(...phase.successCriteria.slice(0, 4));
    for (const step of phase.steps) {
      if (step.expectedOutcome) {
        keyOutcomes.push(`${phase.name}: ${step.expectedOutcome}`);
      }
    }
  }
  for (const entry of params.completedOutcomes ?? []) {
    if (!done.has(entry.phaseId)) continue;
    notes.push(...(entry.notes ?? []));
    keyOutcomes.push(...(entry.keyOutcomes ?? []));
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
    ...(step.mustRead && step.mustRead.length > 0
      ? { mustRead: [...step.mustRead] }
      : {}),
    ...(step.symbols && step.symbols.length > 0
      ? { symbols: [...step.symbols] }
      : {}),
    expectedOutcome: step.expectedOutcome,
    riskLevel: step.riskLevel,
  };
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
