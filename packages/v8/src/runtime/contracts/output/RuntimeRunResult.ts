import { z } from "zod";

import { taskListSchema } from "../../../modules/task-list";
import { verificationRunnerDiagnosticsShape } from "../host/output/RunEventDiagnostics";
import {
  VERIFICATION_OUTCOME_CHECKS_MAX,
  verificationOutcomeCheckSchema,
} from "../verify/VerificationOutcome";
import {
  CLARIFICATION_CONTEXT_LINE_MAX,
  CLARIFICATION_CONTEXT_LINES_MAX,
  CLARIFICATION_PROMPT_MAX,
} from "./ClarificationLimits";
import { convergeReportSchema } from "./ConvergeReport";
import { runtimeRunStatusSchema } from "./RuntimeRunStatus";

export const runtimeToolInvocationSketchSchema = z
  .object({
    invocationId: z.string().min(1),
    toolId: z.string().min(1),
    status: z.enum(["succeeded", "failed", "pending"]),
    /** Path/pattern/argv preview for bridge replay + logs. */
    summary: z.string().min(1).max(500).optional(),
    reasonCode: z.string().min(1).max(80).optional(),
    outputPreview: z.string().max(1_000).optional(),
    /** Stdout/stderr excerpt used to score declared expectOutput at finish. */
    outputExcerpt: z.string().max(4_000).optional(),
    /** Process tool exitCode — authoritative for verify evidence. */
    exitCode: z.number().int().optional(),
  })
  .strict();

export const runtimeUsageSketchSchema = z
  .object({
    modelCalls: z.number().int().nonnegative(),
    toolCalls: z.number().int().nonnegative(),
    loopIterations: z.number().int().nonnegative(),
    heartbeats: z.number().int().nonnegative().optional(),
    inputTokens: z.number().int().nonnegative().optional(),
    outputTokens: z.number().int().nonnegative().optional(),
    cacheHitTokens: z.number().int().nonnegative().optional(),
    cacheMissTokens: z.number().int().nonnegative().optional(),
  })
  .strict();

/** Thin verify-finish sketch (full VerificationRunner still module-owned). */
export const runtimeVerifySketchSchema = z
  .object({
    ranVerify: z.boolean(),
    invalidated: z.boolean(),
    finished: z.boolean(),
    runnerStatus: z
      .enum([
        "passed",
        "failed",
        "skipped",
        "unavailable",
        "repair_requested",
        "repair_capped",
        "blocked",
      ])
      .optional(),
    reasonCodes: z.array(z.string().min(1)).max(24).optional(),
    checksRun: z.array(z.string().min(1)).max(32).optional(),
    /** Per-check results the runner reported. */
    checks: z
      .array(verificationOutcomeCheckSchema)
      .max(VERIFICATION_OUTCOME_CHECKS_MAX)
      .optional(),
    /** Agent verify commands whose latest recorded result missed the expectation. */
    agentVerifyFailed: z.boolean().optional(),
    /** Declared plan verify commands that never ran. */
    agentVerifyUnavailable: z.boolean().optional(),
    /** Every declared plan verify command ran and met its expectation. */
    agentVerifyPassed: z.boolean().optional(),
    /** A declared plan verify command could not run in this environment. */
    agentVerifyEnvironmentLimited: z.boolean().optional(),
    /** Finish score of each declared plan verify command. */
    declaredChecks: verificationRunnerDiagnosticsShape.declaredChecks,
  })
  .strict();

export const runtimeMemoryCommitSketchSchema = z
  .object({
    committed: z.boolean(),
    factCount: z.number().int().nonnegative(),
  })
  .strict();

export const runtimeHandoffSketchSchema = z
  .object({
    fromTaskId: z.string().min(1).optional(),
    toTaskId: z.string().min(1).optional(),
    reason: z.string().min(1),
    doneSummary: z.string().min(1).optional(),
  })
  .strict();

export const runtimeContextSketchSchema = z
  .object({
    summary: z.string().min(1),
    focusPathCount: z.number().int().nonnegative(),
    blockCount: z.number().int().nonnegative(),
  })
  .strict();

export const runtimePromptSketchSchema = z
  .object({
    toolCount: z.number().int().nonnegative(),
    status: z.enum(["complete", "partial", "blocked"]),
  })
  .strict();

/** Longest approval summary the contract accepts. */
export const PENDING_APPROVAL_SUMMARY_MAX_CHARS = 500;

/** Host-facing mutation approval bag (Desktop ApprovalCard / resume). */
export const runtimePendingApprovalSchema = z
  .object({
    approvalId: z.string().min(1),
    fingerprint: z.string().min(1),
    toolName: z.string().min(1),
    callId: z.string().min(1),
    paths: z.array(z.string().min(1)).max(32).optional(),
    arguments: z.unknown().optional(),
    summary: z
      .string()
      .min(1)
      .max(PENDING_APPROVAL_SUMMARY_MAX_CHARS)
      .optional(),
  })
  .strict();

/** Plan/checklist progress for host PlanFollow navigation. */
export const runtimeProgressSketchSchema = z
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
  .strict();

/** Structured “what’s next” after a partial slice (no continue_required). */
export const runtimeNextActionSchema = z
  .object({
    kind: z.enum([
      "continue_checklist",
      "next_campaign_scope",
      "verify_repair",
    ]),
    prompt: z.string().min(1).max(500),
  })
  .strict();

export const runtimeRunResultSchema = z
  .object({
    schemaVersion: z.literal(1),
    runId: z.string().min(1),
    status: runtimeRunStatusSchema,
    route: z.string().optional(),
    plateId: z.string().optional(),
    grantProfile: z.string().optional(),
    planningDepth: z.string().optional(),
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
    durationMs: z.number().int().nonnegative().optional(),
    gateKind: z.string().optional(),
    resumeReenter: z.string().optional(),
    /** Last model text from turn-loop ports when composed. */
    answer: z.string().optional(),
    /** Why a failed run failed, when the runtime knows (host shows it). */
    failure: z
      .object({
        code: z.string().min(1).max(80),
        message: z.string().min(1).max(1_000),
      })
      .strict()
      .optional(),
    usage: runtimeUsageSketchSchema.optional(),
    toolInvocations: z.array(runtimeToolInvocationSketchSchema).optional(),
    /** Pending mutate tool awaiting host approve/deny. */
    pendingApproval: runtimePendingApprovalSchema.optional(),
    /** Step 11 verify-finish sketch when the completed path ran (or skipped). */
    verify: runtimeVerifySketchSchema.optional(),
    /** Finish-time memory commit sketch (module owns durable write). */
    memoryCommit: runtimeMemoryCommitSketchSchema.optional(),
    /** MCP servers stamped onto this run. */
    mcpServerIds: z.array(z.string().min(1)).max(32).optional(),
    /** Task handoff sketch when suspending. */
    handoff: runtimeHandoffSketchSchema.optional(),
    /** Enrich context sketch for bridge context_ready. */
    context: runtimeContextSketchSchema.optional(),
    /** packTurn prompt sketch for bridge prompt_ready. */
    prompt: runtimePromptSketchSchema.optional(),
    /** Host Build freshness vs Store plan fingerprint. */
    planFresh: z.boolean().optional(),
    planFingerprint: z.string().min(1).optional(),
    /**
     * Plan artifact for plan_approval_required (host ApprovalCard).
     * Kept loose so runtime does not re-own planning schemas.
     */
    plan: z.record(z.unknown()).optional(),
    /** Live checklist when derived/settled during the run. */
    taskList: taskListSchema.optional(),
    /** Plan/checklist progress for host navigation. */
    progress: runtimeProgressSketchSchema.optional(),
    /** Durable notebook of finished plan step ids. */
    completedPlanStepIds: z.array(z.string().min(1)).max(200).optional(),
    /** Host CTA after a partial slice. */
    nextAction: runtimeNextActionSchema.optional(),
    /**
     * W10 / D22 — read-only converge vs plan after campaign/desk complete.
     * Hosts show gaps; suggestedPatches are not auto-applied.
     */
    converge: convergeReportSchema.optional(),
    /** User-facing clarification question when gateKind is clarification_required. */
    clarificationPrompt: z.string().min(1).max(CLARIFICATION_PROMPT_MAX).optional(),
    /** Why clarification_required fired (hollow_plan, scope_fork, …). */
    clarifyOrigin: z.string().min(1).max(64).optional(),
    /** 1–2 findings shown above the clarification question. */
    clarificationContext: z
      .array(z.string().min(1).max(CLARIFICATION_CONTEXT_LINE_MAX))
      .max(CLARIFICATION_CONTEXT_LINES_MAX)
      .optional(),
    clarificationOptions: z
      .array(
        z
          .object({
            id: z.string().min(1),
            label: z.string().min(1),
            description: z.string().min(1).optional(),
            recommended: z.boolean().optional(),
            reason: z.string().min(1).optional(),
          })
          .strict(),
      )
      .max(8)
      .optional(),
    /** True when applyGate / mutation path persisted a RuntimeGateCheckpoint. */
    checkpointSaved: z.boolean().optional(),
    /** True when resume hydrated Store slices from a prior snapshot. */
    storeHydrated: z.boolean().optional(),
    /** Intake meta-command outcome, including compacted conversation. */
    sessionControl: z
      .object({
        command: z.string().min(1),
        lifecycle: z.string().min(1),
        answer: z.string(),
        sessionAction: z.enum(["new", "clear"]).optional(),
        compactedConversation: z
          .array(
            z
              .object({
                role: z.enum(["system", "user", "assistant", "tool"]),
                content: z.string(),
                name: z.string().min(1).optional(),
                toolCallId: z.string().min(1).optional(),
                toolCalls: z
                  .array(
                    z
                      .object({
                        id: z.string().min(1),
                        name: z.string().min(1),
                        arguments: z.string(),
                        thoughtSignature: z.string().min(1).optional(),
                      })
                      .strict(),
                  )
                  .optional(),
                attachments: z
                  .array(
                    z
                      .object({
                        kind: z.literal("image"),
                        mimeType: z.string().min(1),
                        data: z.string().min(1),
                        name: z.string().min(1).optional(),
                      })
                      .strict(),
                  )
                  .optional(),
              })
              .strict(),
          )
          .optional(),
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
      .strict()
      .optional(),
    reasonCodes: z.array(z.string()).default([]),
  })
  .strict();

export type RuntimeVerifySketch = z.infer<typeof runtimeVerifySketchSchema>;
export type RuntimeMemoryCommitSketch = z.infer<
  typeof runtimeMemoryCommitSketchSchema
>;
export type RuntimeProgressSketch = z.infer<typeof runtimeProgressSketchSchema>;
export type RuntimeNextAction = z.infer<typeof runtimeNextActionSchema>;
export type RuntimeRunResult = z.infer<typeof runtimeRunResultSchema>;
