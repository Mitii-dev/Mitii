import { z } from "zod";

import {
  DEFAULT_MAX_TASK_PATH_CHARS,
  DEFAULT_MAX_TASK_VERIFY_CHARS,
  DEFAULT_MAX_TASK_WRITE_PATHS,
} from "../../defaults";

/**
 * Structured outcome the executing agent reports for the active row.
 * The engine validates it against recorded evidence — it never trusts prose.
 */

export const PHASE_OUTCOME_SUMMARY_MAX_CHARS = 600;
export const PHASE_OUTCOME_REASON_MAX_CHARS = 300;

export const PHASE_OUTCOME_REASON_CODES = [
  "outcome_accepted",
  "outcome_accepted_command_evidence",
  "outcome_rejected_no_active_task",
  "outcome_rejected_writes_open",
  "outcome_rejected_unchanged_unread",
  "outcome_rejected_unchanged_out_of_scope",
  "outcome_rejected_no_evidence",
  "outcome_rejected_command_failed",
  "outcome_rejected_verify_missing",
  "outcome_rejected_verify_timed_out",
  "outcome_rejected_environment_limited",
  "blocked_recorded",
] as const;

export type PhaseOutcomeReasonCode = (typeof PHASE_OUTCOME_REASON_CODES)[number];

const pathSchema = z.string().trim().min(1).max(DEFAULT_MAX_TASK_PATH_CHARS);

export const phaseUnchangedDeclarationSchema = z
  .object({
    path: pathSchema,
    /** Why no edit is needed (already satisfied, generated, out of scope). */
    reason: z.string().trim().min(1).max(PHASE_OUTCOME_REASON_MAX_CHARS),
  })
  .strict();

export const phaseOutcomeClaimSchema = z.discriminatedUnion("outcome", [
  z
    .object({
      outcome: z.literal("complete"),
      summary: z.string().trim().min(1).max(PHASE_OUTCOME_SUMMARY_MAX_CHARS),
      /** Declared write targets that legitimately need no edit. */
      unchanged: z
        .array(phaseUnchangedDeclarationSchema)
        .max(DEFAULT_MAX_TASK_WRITE_PATHS)
        .optional(),
      /**
       * Command line that was run and passed, for verification rows. Same cap
       * as a row's `verify` so a declared check can always be echoed back.
       */
      verifiedBy: z.string().trim().min(1).max(DEFAULT_MAX_TASK_VERIFY_CHARS).optional(),
    })
    .strict(),
  z
    .object({
      outcome: z.literal("blocked"),
      summary: z.string().trim().min(1).max(PHASE_OUTCOME_SUMMARY_MAX_CHARS),
      /** Stable blocker label chosen by the agent, e.g. `missing_dependency`. */
      blocker: z.string().trim().min(1).max(80).optional(),
    })
    .strict(),
]);

export type PhaseOutcomeClaim = z.infer<typeof phaseOutcomeClaimSchema>;
export type PhaseUnchangedDeclaration = z.infer<
  typeof phaseUnchangedDeclarationSchema
>;

export const phaseOutcomeVerdictSchema = z.object({
  accepted: z.boolean(),
  reasonCode: z.enum(PHASE_OUTCOME_REASON_CODES),
  /** Write targets still neither mutated nor declared unchanged. */
  remainingPaths: z.array(z.string()),
  /** Declarations the engine accepted (subset of the claim). */
  acceptedUnchanged: z.array(phaseUnchangedDeclarationSchema),
});

export type PhaseOutcomeVerdict = z.infer<typeof phaseOutcomeVerdictSchema>;
