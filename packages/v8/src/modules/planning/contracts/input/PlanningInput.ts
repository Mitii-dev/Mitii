import { z } from "zod";

import {
  executionRouteSchema,
  planningDepthSchema,
} from "../../../decision-policy";
import { agentModeSchema } from "../../../request-intake";
import { verificationDiagnosticSchema } from "../../../verification";

import { PLANNING_SCHEMA_VERSION } from "../../constants";
import { DEFAULT_PLANNING_BUDGET_TOKENS } from "../../defaults";
import { discoveryBriefSchema } from "./DiscoveryBrief";
import {
  planArtifactSchema,
  planChangeImpactSchema,
  planContextRefSchema,
  planStepRiskLevelSchema,
} from "../output/PlanArtifact";
import { planStrategyDecisionSchema } from "../output/PlanStrategyDecision";

/**
 * Slim task evidence for planning.
 * Engine maps Request Understanding into this slice so Planning never owns
 * classification internals.
 */
export const planningTaskSizeSchema = z.enum(["small", "medium", "large"]);

export const planningTaskEvidenceSchema = z
  .object({
    primaryIntent: z.string().min(1),
    secondaryIntents: z.array(z.string().min(1)).default([]),
    interactionIntent: z.string().min(1).optional(),
    scope: z.string().min(1),
    complexity: z.string().min(1),
    risk: planStepRiskLevelSchema,
    clarity: z.string().min(1),
    /**
     * Officer / task-analyzer size band. Medium forces bounded discovery
     * (discover_and_plan) unless repair diagnostics drive follow_evidence.
     */
    taskSize: planningTaskSizeSchema.optional(),
    targets: z
      .array(
        z
          .object({
            kind: z.string().min(1),
            value: z.string().min(1),
            explicit: z.boolean(),
          })
          .strict(),
      )
      .default([]),
    constraints: z.array(z.string().min(1)).default([]),
    requestedOutcomes: z.array(z.string().min(1)).default([]),
    recommendsPlanning: z.boolean().optional(),
    recommendsVerification: z.boolean().optional(),
    changeImpact: z.array(planChangeImpactSchema).default([]),
  })
  .strict();

export type PlanningTaskEvidence = z.infer<typeof planningTaskEvidenceSchema>;

/**
 * Optional skill hint for PlanningInput.
 * Kept local (not imported from prompt-construction) to avoid module cycles.
 */
export const planningSkillHintSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1).optional(),
    content: z.string().min(1),
    priority: z.number().int().nonnegative().default(100),
  })
  .strict();

export type PlanningSkillHint = z.infer<typeof planningSkillHintSchema>;

export const explorationDepthSchema = z.enum(["auto", "quick", "deep"]);

export const planningScopedRepoMapSchema = z
  .object({
    entries: z
      .array(
        z
          .object({
            path: z.string().min(1).max(1_000),
            kind: z.string().min(1).max(120).optional(),
            note: z.string().min(1).max(500).optional(),
          })
          .strict(),
      )
      .max(80),
  })
  .strict();

export const planningBuildEvidenceSchema = z
  .object({
    phase: z.literal("before"),
    summary: z.string().min(1).max(4_000),
    diagnostics: z.array(verificationDiagnosticSchema).max(200).optional(),
    failedChecks: z.array(z.string().min(1).max(300)).max(32).optional(),
  })
  .strict();

export type ExplorationDepth = z.infer<typeof explorationDepthSchema>;
export type PlanningScopedRepoMap = z.infer<typeof planningScopedRepoMapSchema>;
export type PlanningBuildEvidence = z.infer<typeof planningBuildEvidenceSchema>;

export const planningImpactReportSchema = z
  .object({
    seedPath: z.string().min(1).max(1_000),
    mustRead: z.array(z.string().min(1).max(500)).max(8).default([]),
    /** Hop-1 production dependents likely to need coordinated edits. */
    likelyModify: z.array(z.string().min(1).max(500)).max(8).default([]),
    affected: z.array(z.string().min(1).max(500)).max(8).default([]),
  })
  .strict();

export type PlanningImpactReport = z.infer<typeof planningImpactReportSchema>;

/**
 * Engine manifest scan of one workspace project. `id` is the project's
 * workspace-relative root (`.` for the workspace root). `testRoots` lists
 * test folders that exist on disk.
 */
export const planningWorkspaceProjectSchema = z
  .object({
    id: z.string().min(1).max(500),
    packageManager: z.string().min(1).max(40).optional(),
    scripts: z
      .record(z.string().max(300))
      .refine((value) => Object.keys(value).length <= 24, {
        message: "At most 24 scripts per project",
      })
      .optional(),
    testRoots: z.array(z.string().min(1).max(500)).max(8).optional(),
  })
  .strict();

export type PlanningWorkspaceProject = z.infer<typeof planningWorkspaceProjectSchema>;

/** One command the engine already ran in this workspace, with what it printed. */
export const planningObservedCommandOutputSchema = z
  .object({
    command: z.string().min(1).max(1_000),
    output: z.string().min(1).max(4_000),
    exitCode: z.number().int().optional(),
  })
  .strict();

export type PlanningObservedCommandOutput = z.infer<
  typeof planningObservedCommandOutputSchema
>;

export const PLANNING_OBSERVED_COMMAND_OUTPUTS_MAX = 16;

/** Why the engine refused the previous draft of this plan; the replan must answer it. */
export const planningPriorRejectionSchema = z
  .object({
    reasonCode: z.string().min(1).max(80),
    qualityCodes: z.array(z.string().min(1).max(80)).max(12).default([]),
    concreteTargets: z.number().int().nonnegative().optional(),
  })
  .strict();

export type PlanningPriorRejection = z.input<typeof planningPriorRejectionSchema>;

/**
 * Boundary input for Planning.
 *
 * `skills` and `processHints` are reserved slots for future process profiles
 * and skill-driven planning guidance. Planning remains dimension-driven;
 * these fields must not become hard-coded plan-type switches.
 */
export const planningInputSchema = z
  .object({
    schemaVersion: z.literal(PLANNING_SCHEMA_VERSION),
    query: z.string().min(1),
    mode: agentModeSchema,
    route: executionRouteSchema,
    planningDepth: planningDepthSchema,
    /** How hard Engine should look before drafting. Orthogonal to planningDepth (visible-plan-or-not). */
    explorationDepth: explorationDepthSchema.default("auto"),
    evidence: planningTaskEvidenceSchema,
    scopedRepoMap: planningScopedRepoMapSchema.optional(),
    buildEvidence: planningBuildEvidenceSchema.optional(),
    /**
     * Selected skill instruction blocks (from Skills module).
     * Optional — Planning must work when Skills is not wired.
     */
    skills: z.array(planningSkillHintSchema).max(8).optional(),
    /**
     * Lightweight process-profile hints (e.g. "auth_identity", "data_migration").
     * Reserved for configurable policies; empty by default.
     */
    processHints: z.array(z.string().min(1).max(120)).max(16).optional(),
    /** Already-reviewed context refs from repository context / discovery. */
    contextReviewed: z.array(planContextRefSchema).max(40).optional(),
    /**
     * Engine-collected file paths already known before discovery (context,
     * explicit targets, prior-turn path hints). Strategy may skip rediscovery
     * when these are present; discovery should read them first.
     */
    knownPathHints: z
      .array(z.string().min(1).max(1_000))
      .max(16)
      .optional(),
    /** Structured evidence from a prior read-only discovery pass. */
    discoveryBrief: discoveryBriefSchema.optional(),
    /** User-edited or previously approved plan to revise/validate. */
    priorPlan: planArtifactSchema.optional(),
    /** Engine-owned strategy. Normal runs set this after resolvePlanStrategyRules. */
    strategyOverride: planStrategyDecisionSchema.optional(),
    budgetTokens: z
      .number()
      .int()
      .positive()
      .default(DEFAULT_PLANNING_BUDGET_TOKENS),
    /**
     * Window-derived live-list hint. Overflow diagnostic batches stay on
     * the plan (up to working-set maxBatchesOnPlan); this does not drop them.
     */
    maxDiagnosticSteps: z.number().int().positive().optional(),
    /**
     * Write-file cap per diagnostic Change step. Engine passes the window
     * mutation preferredBatchSize so one error class becomes several batches.
     */
    maxFilesPerBatch: z.number().int().positive().max(48).optional(),
    /**
     * Engine-collected hop-1 graph reports. Used only for follow_evidence
     * working-set annotation. Planning never walks the graph itself.
     */
    impactReports: z.array(planningImpactReportSchema).max(40).optional(),
    /** Prior plan facts recalled from memory. Current excerpts win on conflict. */
    recalledFacts: z.array(z.string().min(1).max(500)).max(16).optional(),
    /** Bounded repository-context text for paths already under review. */
    contextNotes: z.array(z.string().min(1).max(500)).max(12).optional(),
    /** Set on the single replan after the engine's plan gate refused a draft. */
    priorRejection: planningPriorRejectionSchema.optional(),
    /** Engine catalog: declared scripts and existing test folders per project. */
    workspaceProjects: z.array(planningWorkspaceProjectSchema).max(8).optional(),
    /**
     * Real command output recorded earlier in this run. A Verify step's
     * `expectOutput` is kept only when the text was observed somewhere.
     */
    observedCommandOutputs: z
      .array(planningObservedCommandOutputSchema)
      .max(PLANNING_OBSERVED_COMMAND_OUTPUTS_MAX)
      .optional(),
  })
  .strict();

export type PlanningInput = z.input<typeof planningInputSchema>;
export type PlanningParsedInput = z.infer<typeof planningInputSchema>;
