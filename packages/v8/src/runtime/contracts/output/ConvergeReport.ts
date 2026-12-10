/**
 * W10 / D22 — read-only post-Build converge vs plan (Spec Kit analyze spirit).
 * Hosts display gaps; never auto-mutates code or the plan twin.
 */

import { z } from "zod";

export const CONVERGE_REPORT_SCHEMA_VERSION = 1 as const;

export const convergePhaseStatusSchema = z.enum([
  "completed",
  "partial",
  "pending",
  "skipped",
]);

export const convergeGapKindSchema = z.enum([
  "missing_target_refs",
  "untouched_target_ref",
  "incomplete_step",
  "scope_creep_path",
  "verify_not_run",
  "verify_failed",
]);

export const convergeStatusSchema = z.enum(["converged", "gaps", "skipped"]);

export const convergeGapSchema = z
  .object({
    kind: convergeGapKindSchema,
    phaseId: z.string().min(1).max(120).optional(),
    stepId: z.string().min(1).max(120).optional(),
    path: z.string().min(1).max(1_000).optional(),
    message: z.string().min(1).max(500),
  })
  .strict();

export const convergePhaseSketchSchema = z
  .object({
    phaseId: z.string().min(1).max(120),
    phaseName: z.string().min(1).max(200),
    status: convergePhaseStatusSchema,
    completedStepIds: z.array(z.string().min(1).max(120)).max(64),
    missingStepIds: z.array(z.string().min(1).max(120)).max(64),
  })
  .strict();

export const convergeSuggestedPatchesSchema = z
  .object({
    openQuestions: z.array(z.string().min(1).max(500)).max(12).default([]),
    gapTasks: z
      .array(
        z
          .object({
            title: z.string().min(1).max(200),
            sourceRef: z.string().min(1).max(120).optional(),
            write: z.array(z.string().min(1).max(1_000)).max(16).optional(),
            detail: z.string().min(1).max(500).optional(),
          })
          .strict(),
      )
      .max(16)
      .default([]),
  })
  .strict();

export const convergeReportSchema = z
  .object({
    schemaVersion: z.literal(CONVERGE_REPORT_SCHEMA_VERSION),
    status: convergeStatusSchema,
    planFingerprint: z.string().min(1).max(128).optional(),
    summaryMarkdown: z.string().min(1).max(2_000),
    phases: z.array(convergePhaseSketchSchema).max(12),
    gaps: z.array(convergeGapSchema).max(48),
    scopeCreepPaths: z.array(z.string().min(1).max(1_000)).max(32),
    untouchedPlanTargets: z.array(z.string().min(1).max(1_000)).max(32),
    suggestedPatches: convergeSuggestedPatchesSchema,
    reasonCodes: z.array(z.string().min(1).max(120)).max(48),
  })
  .strict();

export type ConvergeReport = z.infer<typeof convergeReportSchema>;
export type ConvergeGap = z.infer<typeof convergeGapSchema>;
export type ConvergeStatus = z.infer<typeof convergeStatusSchema>;
