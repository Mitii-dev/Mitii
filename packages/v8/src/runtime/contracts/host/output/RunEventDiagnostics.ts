import { z } from "zod";

/**
 * Optional measurement fields carried on host RunEvents so a session log can
 * explain a run after the fact: why it routed, how big each request was,
 * and why verification reached its verdict. Display-free and bounded.
 */

export const DIRECTION_REASON_CODES_MAX = 12;
export const RUNNER_REASON_CODES_MAX = 12;
export const DECLARED_VERIFY_CHECKS_MAX = 8;
export const DECLARED_VERIFY_OUTPUT_TAIL_CHARS = 600;
export const COMPACTION_STAGES_MAX = 8;

/** Request-understanding vote behind `decision_made`. */
export const decisionDirectionSchema = z
  .object({
    primaryTaskIntent: z.string().min(1).max(40),
    interactionIntent: z.string().min(1).max(40).optional(),
    /** True when the model ballot was unusable and the deterministic assessor decided. */
    fallback: z.boolean(),
    reasonCodes: z
      .array(z.string().min(1).max(80))
      .max(DIRECTION_REASON_CODES_MAX),
  })
  .strict();

export const DECLARED_VERIFY_OUTCOMES = [
  "met",
  "not_run",
  "wrong_exit",
  "missing_output",
  "environment",
  "leftover",
] as const;

/** Finish-time score of one declared plan verify command. */
export const declaredVerifyCheckSchema = z
  .object({
    command: z.string().min(1).max(300),
    outcome: z.enum(DECLARED_VERIFY_OUTCOMES),
    expectedExit: z.number().int().min(0).max(255),
    expectOutput: z.string().min(1).max(300).optional(),
    exitCode: z.number().int().nullable().optional(),
    /** End of the scored output, so `expectOutput` misses can be replayed from logs. */
    outputTail: z.string().max(DECLARED_VERIFY_OUTPUT_TAIL_CHARS).optional(),
  })
  .strict();

export const verificationRunnerDiagnosticsShape = {
  runnerStatus: z.string().min(1).max(40).optional(),
  runnerReasonCodes: z
    .array(z.string().min(1).max(80))
    .max(RUNNER_REASON_CODES_MAX)
    .optional(),
  declaredChecks: z
    .array(declaredVerifyCheckSchema)
    .max(DECLARED_VERIFY_CHECKS_MAX)
    .optional(),
} as const;

/** Why the Plan discovery dig ended (on `stage_completed` for stage `discovery`). */
export const discoveryStopSchema = z
  .object({
    /** A dig stop code such as `discovery_dig_llm_ready` or `discovery_model_loop_turn_cap`. */
    reasonCode: z.string().min(1).max(80),
    modelTurns: z.number().int().nonnegative(),
  })
  .strict();

export const PLAN_REJECTION_QUALITY_CODES_MAX = 12;

/** Why the plan gate refused a drafted plan (on `stage_completed` for stage `plan_ready`). */
export const planRejectionSchema = z
  .object({
    /** A hollow or quality code such as `plan_hollow_no_concrete_targets` or `plan_quality_failed`. */
    reasonCode: z.string().min(1).max(80),
    /** Quality bar codes behind the verdict, empty when only the hollow rule fired. */
    qualityCodes: z
      .array(z.string().min(1).max(80))
      .max(PLAN_REJECTION_QUALITY_CODES_MAX),
    /** Steps naming a concrete file, write target, or workspace command. */
    concreteTargets: z.number().int().nonnegative(),
  })
  .strict();

export const modelTurnDiagnosticsShape = {
  /** Messages sent on this request, after compaction. */
  messageCount: z.number().int().nonnegative().optional(),
  /** Compaction ladder stages that changed history before this request. */
  compactionStages: z
    .array(z.string().min(1).max(40))
    .max(COMPACTION_STAGES_MAX)
    .optional(),
} as const;

export type DecisionDirection = z.infer<typeof decisionDirectionSchema>;
export type DiscoveryStop = z.infer<typeof discoveryStopSchema>;
export type PlanRejection = z.infer<typeof planRejectionSchema>;
export type DeclaredVerifyCheck = z.infer<typeof declaredVerifyCheckSchema>;
export type DeclaredVerifyOutcome = (typeof DECLARED_VERIFY_OUTCOMES)[number];
