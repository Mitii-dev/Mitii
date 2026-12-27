import { z } from "zod";

import {
  verificationCheckKindSchema as moduleCheckKindSchema,
  verificationCheckOutcomeSchema as moduleCheckOutcomeSchema,
} from "../../../modules/verification";
import {
  verificationCheckKindSchema,
  verificationOnFailureSchema,
} from "./VerificationRequest";

/**
 * Runtime-facing verification outcome (§12 / S12-CONTRACT).
 */

export const VERIFICATION_OUTCOME_CHECKS_MAX = 20;
export const VERIFICATION_OUTCOME_CHECK_SUMMARY_MAX = 2000;

/** One check the verification runner executed, as the module reported it. */
export const verificationOutcomeCheckSchema = z
  .object({
    checkId: z.string().min(1).max(200),
    kind: moduleCheckKindSchema,
    outcome: moduleCheckOutcomeSchema,
    summary: z.string().min(1).max(VERIFICATION_OUTCOME_CHECK_SUMMARY_MAX),
  })
  .strict();

export type VerificationOutcomeCheck = z.infer<
  typeof verificationOutcomeCheckSchema
>;

export const verificationOutcomeStatusSchema = z.enum([
  "passed",
  "failed",
  "skipped",
  "unavailable",
  "repair_requested",
  "repair_capped",
  "blocked",
]);

export const verificationOutcomeSchema = z
  .object({
    schemaVersion: z.literal(1),
    status: verificationOutcomeStatusSchema,
    checksRun: z.array(verificationCheckKindSchema).default([]),
    /** Per-check results from the runner; absent when the runner reports none. */
    checks: z
      .array(verificationOutcomeCheckSchema)
      .max(VERIFICATION_OUTCOME_CHECKS_MAX)
      .optional(),
    onFailure: verificationOnFailureSchema.optional(),
    repairPass: z.number().int().nonnegative().default(0),
    shouldReturnToLoop: z.boolean().default(false),
    shouldSuspendContinue: z.boolean().default(false),
    summary: z.string().optional(),
    /** Introduced vs baseline, in touched scope (S12-BASELINE). */
    newRegressions: z.array(z.string()).default([]),
    /** Pre-existing signatures still present — reported, not blocking. */
    baselineLeftovers: z.array(z.string()).default([]),
    reasonCodes: z.array(z.string()).default([]),
  })
  .strict();

export type VerificationOutcome = z.infer<typeof verificationOutcomeSchema>;
export type VerificationOutcomeStatus = z.infer<
  typeof verificationOutcomeStatusSchema
>;
