import { z } from "zod";

import { PLAN_STEP_PATH_LIMITS } from "../../rules";

/**
 * One-shot model draft for `discover_and_plan`, emitted after the read-only
 * discovery loop already looked. Change+Verify only — no Discover phaseHint,
 * discovery already happened.
 */
export const discoveredPlanStepSchema = z
  .object({
    phaseHint: z.enum(["change", "verify"]),
    intent: z.string().min(1).max(1_000),
    actionSummary: z.string().min(1).max(4_000),
    /** Scope / grounding. Prefer `write` for paths the step must mutate. */
    targetRefs: z
      .array(z.string().min(1).max(500))
      .max(PLAN_STEP_PATH_LIMITS.draftPaths),
    /**
     * Paths this Change step must mutate (patch/move/delete). Lists longer
     * than a plan step's write limit are split, never truncated.
     */
    write: z
      .array(z.string().min(1).max(500))
      .max(PLAN_STEP_PATH_LIMITS.draftPaths)
      .optional(),
    /** Read-only context for the step — never settlement writes. */
    mustRead: z
      .array(z.string().min(1).max(500))
      .max(PLAN_STEP_PATH_LIMITS.mustRead)
      .optional(),
    expectedOutcome: z.string().min(1).max(2_000),
    /** Declared verify command for Verify steps. */
    verification: z.string().min(1).max(1_000).optional(),
    expectedExit: z.number().int().min(0).max(255).optional(),
    expectOutput: z.string().min(1).max(300).optional(),
    /** Optional — true when re-running this step is safe (D24). */
    retrySafe: z.boolean().optional(),
  })
  .strict();

export const discoveredPlanDraftSchema = z
  .object({
    /** Short plan title (one line). Not the full user prompt. */
    objective: z.string().min(1).max(2_000).optional(),
    /** Current-state findings from dig evidence (required for research/migration asks). */
    findings: z.array(z.string().min(1).max(500)).max(16).optional(),
    /** Target tree / naming rules from observed layout (not an invented package). */
    proposedStructure: z.string().min(1).max(4_000).optional(),
    rules: z.array(z.string().min(1).max(500)).max(16).optional(),
    outputShape: z.string().min(1).max(4_000).optional(),
    outOfScope: z.array(z.string().min(1).max(300)).max(12).optional(),
    /**
     * Mermaid flowchart body without fences — e.g. discover→load→grade or
     * Phase1→Phase2→Phase3→Phase4. Never a useless Change→Verify only.
     */
    flowMermaid: z.string().min(1).max(4_000).optional(),
    /**
     * Concrete shell commands for the Verification matrix (pnpm/npm/…).
     * Prefer real package scripts over generic lint/typecheck/tests labels.
     */
    verificationCommands: z.array(z.string().min(1).max(300)).max(12).optional(),
    openQuestions: z.array(z.string().min(1).max(500)).max(12).optional(),
    // Keep in sync with DISCOVERED_PLAN_POLICY.maxSteps + JSON schema.
    steps: z.array(discoveredPlanStepSchema).max(32),
  })
  .strict();

export type DiscoveredPlanStep = z.infer<typeof discoveredPlanStepSchema>;
export type DiscoveredPlanDraft = z.infer<typeof discoveredPlanDraftSchema>;
