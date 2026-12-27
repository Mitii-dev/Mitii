import { z } from "zod";

import {
  PLAN_CHANGE_IMPACTS,
  PLAN_CONTEXT_KINDS,
  PLAN_STEP_RISK_LEVELS,
  PLANNING_SCHEMA_VERSION,
} from "../../constants";
import { PLAN_STEP_PATH_LIMITS } from "../../rules";
import { discoveryReadinessSchema } from "../input/DiscoveryBrief";

export const planStepRiskLevelSchema = z.enum(PLAN_STEP_RISK_LEVELS);
export const planChangeImpactSchema = z.enum(PLAN_CHANGE_IMPACTS);
export const planContextKindSchema = z.enum(PLAN_CONTEXT_KINDS);

export type PlanStepRiskLevel = z.infer<typeof planStepRiskLevelSchema>;
export type PlanChangeImpact = z.infer<typeof planChangeImpactSchema>;
export type PlanContextKind = z.infer<typeof planContextKindSchema>;

export const planContextRefSchema = z
  .object({
    kind: planContextKindSchema,
    ref: z.string().min(1).max(1_000),
    note: z.string().min(1).max(500).optional(),
  })
  .strict();

export type PlanContextRef = z.infer<typeof planContextRefSchema>;

export const planStepSchema = z
  .object({
    id: z.string().min(1).max(64),
    intent: z.string().min(1).max(1_000),
    /**
     * Scope / grounding paths (display + discovery). Not settlement.
     * Settlement uses `write`. Omitted write still falls back to targetRefs.
     */
    targetRefs: z
      .array(z.string().min(1).max(500))
      .max(PLAN_STEP_PATH_LIMITS.targetRefs)
      .default([]),
    /**
     * Paths this Change step must mutate to settle. Prefer over targetRefs.
     * Moves list the source (and optional destination) paths here.
     */
    write: z
      .array(z.string().min(1).max(500))
      .max(PLAN_STEP_PATH_LIMITS.write)
      .optional(),
    actionSummary: z.string().min(1).max(4_000),
    expectedOutcome: z.string().min(1).max(2_000),
    verification: z.string().min(1).max(1_000).optional(),
    /** Expected process exit for the declared verify command. Omitted means 0. */
    expectedExit: z.number().int().min(0).max(255).optional(),
    /** Required substring in recorded stdout/stderr for the verify command. */
    expectOutput: z.string().min(1).max(300).optional(),
    riskLevel: planStepRiskLevelSchema.default("low"),
    /**
     * D24 / G4 — step is safe to re-run on resume / re-Build without double-applying.
     * Soft signal for big+ plans; omitted when unknown.
     */
    retrySafe: z.boolean().optional(),
    /** Files to load before writing this step. Optional; filled from graph dependencies. */
    mustRead: z
      .array(z.string().min(1).max(500))
      .max(PLAN_STEP_PATH_LIMITS.mustRead)
      .optional(),
    /** Declared symbols this step edits or calls. */
    symbols: z.array(z.string().min(1).max(200)).max(8).optional(),
    /** Production dependents likely to need coordinated edits. */
    likelyModify: z.array(z.string().min(1).max(500)).max(8).optional(),
    /** Files likely to break after this write. Optional; filled from graph dependents. */
    affected: z.array(z.string().min(1).max(500)).max(8).optional(),
  })
  .strict();

export type PlanStep = z.infer<typeof planStepSchema>;

/** Global / per-phase Skills · MCP · helpers recorded at plan time (W8 / D14–D15). */
export const planCapabilitiesSchema = z
  .object({
    skillIds: z.array(z.string().min(1).max(120)).max(16).default([]),
    mcpIds: z.array(z.string().min(1).max(120)).max(16).default([]),
    helpers: z.array(z.string().min(1).max(300)).max(16).default([]),
  })
  .strict();

export type PlanCapabilities = z.infer<typeof planCapabilitiesSchema>;

export const planPhaseSchema = z
  .object({
    id: z.string().min(1).max(64),
    name: z.string().min(1).max(120),
    purpose: z.string().min(1).max(500),
    steps: z.array(planStepSchema).min(1).max(20),
    dependencies: z.array(z.string().min(1).max(64)).max(16).default([]),
    successCriteria: z.array(z.string().min(1).max(300)).max(12).default([]),
    /**
     * G10 — soft marker that this phase may run alongside siblings sharing
     * `parallelGroup` (execute remains getPhase-serial by default).
     */
    parallelizable: z.boolean().optional(),
    /** Optional label grouping sibling phases that can proceed together. */
    parallelGroup: z.string().min(1).max(64).optional(),
    /** Phase-scoped Skills / MCP / helper pointers for getPhase packs. */
    capabilities: planCapabilitiesSchema.optional(),
  })
  .strict();

export type PlanPhase = z.infer<typeof planPhaseSchema>;

export const planRiskSchema = z
  .object({
    id: z.string().min(1).max(64),
    summary: z.string().min(1).max(500),
    severity: planStepRiskLevelSchema,
    mitigation: z.string().min(1).max(500).optional(),
  })
  .strict();

export type PlanRisk = z.infer<typeof planRiskSchema>;

export const planAlternativeSchema = z
  .object({
    id: z.string().min(1).max(64),
    summary: z.string().min(1).max(500),
    tradeoff: z.string().min(1).max(500).optional(),
  })
  .strict();

export type PlanAlternative = z.infer<typeof planAlternativeSchema>;

export const planVerificationSchema = z
  .object({
    checks: z.array(z.string().min(1).max(300)).max(20).default([]),
    manualQa: z.array(z.string().min(1).max(300)).max(12).default([]),
    commands: z.array(z.string().min(1).max(300)).max(12).default([]),
  })
  .strict();

export type PlanVerification = z.infer<typeof planVerificationSchema>;

export const planDimensionsSchema = z
  .object({
    scope: z.string().min(1).max(64),
    risk: planStepRiskLevelSchema,
    clarity: z.string().min(1).max(64),
    complexity: z.string().min(1).max(64),
    changeImpact: z.array(planChangeImpactSchema).max(8).default([]),
  })
  .strict();

export type PlanDimensions = z.infer<typeof planDimensionsSchema>;

/**
 * Generic planning artifact — policy- and evidence-driven, not plan-type-driven.
 * Handles feature, bugfix, migration, refactor, etc. with one shape.
 */
export const planArtifactSchema = z
  .object({
    schemaVersion: z.literal(PLANNING_SCHEMA_VERSION),
    objective: z.string().min(1).max(2_000),
    /** Dig-backed findings (inconsistencies / ownership) — shown before phases in plan MD. */
    findings: z.array(z.string().min(1).max(500)).max(16).optional(),
    /**
     * Proposed target tree / naming rules (plain text or indented tree).
     * Shown as ## Proposed target structure in plan MD.
     */
    proposedStructure: z.string().min(1).max(4_000).optional(),
    /** Invariants the change must preserve or enforce. */
    rules: z.array(z.string().min(1).max(500)).max(16).optional(),
    /** Structured output / record shape when the change has a data contract. */
    outputShape: z.string().min(1).max(4_000).optional(),
    /** Neighboring behavior the plan leaves unchanged. */
    outOfScope: z.array(z.string().min(1).max(300)).max(12).optional(),
    /**
     * Optional Mermaid flowchart body (no fences) — load path or migration
     * phases. Preferred over the trivial Change→Verify fallback.
     */
    flowMermaid: z.string().min(1).max(4_000).optional(),
    assumptions: z.array(z.string().min(1).max(500)).max(20).default([]),
    openQuestions: z.array(z.string().min(1).max(500)).max(12).default([]),
    contextReviewed: z.array(planContextRefSchema).max(40).default([]),
    constraints: z.array(z.string().min(1).max(500)).max(20).default([]),
    dimensions: planDimensionsSchema,
    phases: z.array(planPhaseSchema).min(1).max(12),
    risks: z.array(planRiskSchema).max(20).default([]),
    alternatives: z.array(planAlternativeSchema).max(8).default([]),
    verification: planVerificationSchema,
    rollback: z.string().min(1).max(1_000).optional(),
    approvalRequired: z.boolean(),
    processHintsApplied: z.array(z.string().min(1).max(120)).max(16).default([]),
    /** Dig progress for saved MD / host (W3c). Absent when dig did not score. */
    discoveryReadiness: discoveryReadinessSchema.optional(),
    /** Global Skills / MCP / helpers for execute getPhase packs (W8). */
    capabilities: planCapabilitiesSchema.optional(),
  })
  .strict();

export type PlanArtifact = z.infer<typeof planArtifactSchema>;
