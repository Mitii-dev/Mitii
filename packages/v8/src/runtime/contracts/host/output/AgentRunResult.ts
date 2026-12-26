import { z } from "zod";

import {
  executionRouteSchema,
  planningDepthSchema,
} from "../../../../modules/decision-policy";
import {
  planArtifactSchema,
  planStrategyDecisionSchema,
} from "../../../../modules/planning";
import { taskListSchema } from "../../../../modules/task-list";
import { repositoryStateReferenceSchema } from "../../../../modules/repository-state";
import {
  repoBuildStateSchema,
  verificationRecordSchema,
} from "../../../../modules/verification";
import { runEvidenceSchema } from "./RunEvidence";
import { modelMessageSchema } from "../../../../modules/model-gateway";

import {
  AGENT_ENGINE_SCHEMA_VERSION,
  AGENT_REASON_CODES,
  AGENT_RUN_STATUSES,
  AGENT_SUSPENSION_KINDS,
} from "../constants";

export const agentRunStatusSchema = z.enum(AGENT_RUN_STATUSES);
export const agentSuspensionKindSchema = z.enum(AGENT_SUSPENSION_KINDS);
export const agentReasonCodeSchema = z.enum(AGENT_REASON_CODES);

export const sessionControlResultSchema = z
  .object({
    command: z.string().min(1),
    lifecycle: z.enum([
      "side_channel",
      "stop",
      "finalize",
      "agent_turn",
      "agent_turn_with_args",
    ]),
    answer: z.string(),
    sessionAction: z.enum(["new", "clear"]).optional(),
    compactedConversation: z.array(modelMessageSchema).optional(),
    compactStats: z
      .object({
        beforeMessages: z.number().int().nonnegative(),
        afterMessages: z.number().int().nonnegative(),
        omittedTokens: z.number().int().nonnegative(),
        pressure: z.string().min(1),
        stagesApplied: z.array(z.string()),
      })
      .strict()
      .optional(),
  })
  .strict();

export type SessionControlRunResult = z.infer<typeof sessionControlResultSchema>;

export const agentRunUsageSchema = z
  .object({
    modelCalls: z.number().int().nonnegative(),
    toolCalls: z.number().int().nonnegative(),
    loopIterations: z.number().int().nonnegative(),
    inputTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative().optional(),
    cacheHitTokens: z.number().int().nonnegative().optional(),
    cacheMissTokens: z.number().int().nonnegative().optional(),
    fileReadCalls: z.number().int().nonnegative().optional(),
    uniqueFilePathsTouched: z.number().int().nonnegative().optional(),
  })
  .strict();

export type AgentRunUsage = z.infer<typeof agentRunUsageSchema>;

export const clarificationOptionSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    // Coerce "" → undefined so slot ballots without descriptions do not fail the run.
    description: z
      .string()
      .optional()
      .transform((value) => {
        const trimmed = value?.trim();
        return trimmed && trimmed.length > 0 ? trimmed : undefined;
      }),
    recommended: z.boolean().optional(),
    reason: z
      .string()
      .optional()
      .transform((value) => {
        const trimmed = value?.trim();
        return trimmed && trimmed.length > 0 ? trimmed : undefined;
      }),
  })
  .strict();

export const agentRunSuspensionSchema = z
  .object({
    kind: agentSuspensionKindSchema,
    rationale: z.string().min(1),
    /** Short user-facing question — never the full composed host prompt. */
    clarificationPrompt: z.string().min(1).max(2_000).optional(),
    /** Why clarification_required fired (hollow_plan, scope_fork, …). */
    clarifyOrigin: z.string().min(1).max(64).optional(),
    clarificationContext: z.array(z.string().min(1).max(240)).max(2).optional(),
    clarificationOptions: z.array(clarificationOptionSchema).max(8).optional(),
    /** Structured plan awaiting approval/edit when kind is plan_approval_required. */
    plan: planArtifactSchema.optional(),
    approval: z
      .object({
        approvalId: z.string().min(1),
        fingerprint: z.string().min(1),
        toolName: z.string().min(1),
        callId: z.string().min(1),
        paths: z.array(z.string()).optional(),
        arguments: z.unknown().optional(),
      })
      .strict()
      .optional(),
    grantExpansion: z
      .object({
        expansionId: z.string().min(1),
        extraPaths: z.array(z.string()).max(50),
        /** Absolute outside-workspace roots awaiting approval. */
        externalRoots: z.array(z.string()).max(20).optional(),
        currentPathScopes: z.array(z.string()).max(20).optional(),
      })
      .strict()
      .optional(),
    continuePrompt: z.string().min(1).max(4_000).optional(),
  })
  .strict();

export type AgentRunSuspension = z.infer<typeof agentRunSuspensionSchema>;

export const agentRunResultSchema = z
  .object({
    schemaVersion: z.literal(AGENT_ENGINE_SCHEMA_VERSION),
    runId: z.string().min(1),
    requestId: z.string().min(1),
    status: agentRunStatusSchema,
    /**
     * `partial` when the run ended with execute-desk work still open
     * (status stays `completed` for host compatibility). Absent = full.
     */
    completion: z.enum(["full", "partial"]).optional(),
    route: executionRouteSchema.optional(),
    planningDepth: planningDepthSchema.optional(),
    answer: z.string().optional(),
    /** Structured plan when planningDepth produced an artifact. */
    plan: planArtifactSchema.optional(),
    /** How the plan should be followed after draft, approval, or host carry. */
    planStrategy: planStrategyDecisionSchema.optional(),
    /** Compact live checklist. Absent in ask mode. Never auto-completed. */
    taskList: taskListSchema.optional(),
    /** Plan/checklist progress for host PlanFollow navigation. */
    progress: z
      .object({
        planCompletedCount: z.number().int().nonnegative(),
        planTotalCount: z.number().int().nonnegative(),
        doneCount: z.number().int().nonnegative(),
        pendingCount: z.number().int().nonnegative(),
        nextTitle: z.string().min(1).max(200).optional(),
        nextDetail: z.string().min(1).max(500).optional(),
        openTitles: z.array(z.string().min(1).max(200)).max(6).default([]),
        activePhaseId: z.string().min(1).max(64).optional(),
        completedPhaseIds: z.array(z.string().min(1).max(64)).max(24).optional(),
        phaseStatus: z.enum(["running", "paused", "blocked", "done"]).optional(),
        phases: z
          .array(
            z
              .object({
                id: z.string().min(1).max(64),
                name: z.string().min(1).max(120),
                status: z.enum(["pending", "active", "done", "paused", "blocked"]),
              })
              .strict(),
          )
          .max(24)
          .optional(),
      })
      .strict()
      .optional(),
    /** Durable notebook of finished plan step ids. */
    completedPlanStepIds: z.array(z.string().min(1)).max(200).optional(),
    /** Host CTA after a partial slice (no continue_required). */
    nextAction: z
      .object({
        kind: z.enum([
          "continue_checklist",
          "next_campaign_scope",
          "verify_repair",
        ]),
        prompt: z.string().min(1).max(500),
      })
      .strict()
      .optional(),
    repoBuildStateBefore: repoBuildStateSchema.optional(),
    repoBuildStateAfter: repoBuildStateSchema.optional(),
    verificationRecord: verificationRecordSchema.optional(),
    evidence: runEvidenceSchema.optional(),
    suspension: agentRunSuspensionSchema.optional(),
    pinnedState: repositoryStateReferenceSchema.optional(),
    /**
     * Intake meta-command outcome (/compact, /new, /help, …).
     * Hosts persist `compactedConversation` when present.
     */
    sessionControl: sessionControlResultSchema.optional(),
    reasonCodes: z.array(agentReasonCodeSchema).min(1),
    warnings: z.array(z.string()),
    usage: agentRunUsageSchema,
    durationMs: z.number().int().nonnegative(),
    plateId: z.string().min(1).max(80).optional(),
    planGate: z.enum(["none", "required_before_execute"]).optional(),
    taskBand: z.enum(["small", "medium", "large"]).optional(),
    taskSizeSource: z.enum(["officer", "agent", "tripwire", "default"]).optional(),
    promotionHistory: z
      .array(
        z
          .object({
            band: z.enum(["small", "medium", "large"]),
            source: z.enum(["officer", "agent", "tripwire", "default"]),
            reason: z.string().min(1).max(200),
          })
          .strict(),
      )
      .max(8)
      .optional(),
    outcomeClass: z
      .enum([
        "completed",
        "model_fault",
        "runtime_bug",
        "environment",
        "budget_exhausted",
      ])
      .optional(),
    error: z
      .object({
        code: z.string().min(1),
        message: z.string().min(1),
      })
      .strict()
      .optional(),
  })
  .strict();

export type AgentRunResult = z.infer<typeof agentRunResultSchema>;
export type AgentRunStatus = z.infer<typeof agentRunStatusSchema>;
export type AgentReasonCode = z.infer<typeof agentReasonCodeSchema>;
export type AgentSuspensionKind = z.infer<typeof agentSuspensionKindSchema>;
