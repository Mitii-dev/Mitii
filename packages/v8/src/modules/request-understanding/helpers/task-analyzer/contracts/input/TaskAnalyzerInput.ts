import { z } from "zod";

import {
  InteractionIntentEnum,
  intentClassificationSchema,
} from "../../../intent/schema";
import { ReferencedArtifactSchema } from "../output/TaskAnalysisStages";

const superIntentScoreSchema = z.object({
  intent: intentClassificationSchema.shape.primaryTaskIntent,
  score: z.number(),
  ruleScore: z.number(),
  llmScore: z.number(),
});

const superIntentClarificationOptionSchema = z.object({
  /** Namespaced option id for structured resume. */
  id: z.string().min(1).max(200),
  /** Present when the option is intent-shaped; optional for situation slots. */
  intent: intentClassificationSchema.shape.primaryTaskIntent.optional(),
  label: z.string(),
  description: z.string(),
  confidence: z.number().min(0).max(1),
  recommended: z.boolean().optional(),
  reason: z.string().min(1).optional(),
});

const superIntentClarificationSchema = z.object({
  question: z.string(),
  options: z.array(superIntentClarificationOptionSchema),
  slotKind: z
    .enum(["interaction", "target", "scope", "outcome", "intent"])
    .optional(),
});

const superIntentDiagnosticsSchema = z.object({
  ruleSource: z
    .enum(["explicit_rule", "heuristic_rule", "llm"])
    .optional(),
  matchedRule: z.string().optional(),
  rulePrimaryIntent: intentClassificationSchema.shape.primaryTaskIntent.optional(),
  llmPrimaryIntent: intentClassificationSchema.shape.primaryTaskIntent,
  ruleInteractionIntent: InteractionIntentEnum.optional(),
  llmInteractionIntent: InteractionIntentEnum,
  taskAgreement: z.boolean(),
  interactionAgreement: z.boolean(),
  interactionConflict: z.boolean(),
  agreementBonusApplied: z.number(),
  disagreementPenaltyApplied: z.number(),
  minimumConfidence: z.number(),
  minimumMargin: z.number(),
  officerFallback: z.enum(["rule", "safe"]).optional(),
});

export const superIntentResultSchema = z.object({
  status: z.enum(["accepted", "clarification_required"]),
  classification: intentClassificationSchema,
  scores: z.array(superIntentScoreSchema),
  confidenceMargin: z.number().min(0).max(1),
  recommendsClarification: z.boolean(),
  clarification: superIntentClarificationSchema.optional(),
  diagnostics: superIntentDiagnosticsSchema,
});

export const taskAnalyzerInputSchema = z.object({
  userMessage: z.string(),
  intent: superIntentResultSchema,
  referencedArtifacts: z.array(ReferencedArtifactSchema).optional(),
  /**
   * Optional workspace-relative paths (e.g. repo-map entries) used to fuzzy-
   * resolve basename / partial file targets after explicit extraction.
   */
  candidateRelativePaths: z.array(z.string().min(1)).optional(),
  /**
   * Intake turn kind — continuation turns soften clarity forced by intent flags.
   */
  turnKind: z
    .enum(["new", "continue", "steer", "follow_up", "recover"])
    .optional(),
  /** Investigator size draft when Officer did not emit taskSize. */
  sizeDraft: z
    .object({
      taskSize: z.enum(["small", "medium", "large"]),
      reasons: z.array(z.string()).max(12),
    })
    .optional(),
});

export type TaskAnalyzerInput = z.infer<typeof taskAnalyzerInputSchema>;
