import { z } from "zod";

export const runSummaryVerifiedSchema = z
  .object({
    status: z.enum(["passed", "failed", "could_not_run", "not_run", "unknown"]),
    command: z.string().max(300).optional(),
    passed: z.number().int().nonnegative().optional(),
    failed: z.number().int().nonnegative().optional(),
    skipped: z.number().int().nonnegative().optional(),
    total: z.number().int().nonnegative().optional(),
    note: z.string().max(500).optional(),
  })
  .strict();

export const runSummarySuccessSchema = z
  .object({
    schemaVersion: z.literal(1),
    kind: z.literal("summary"),
    headline: z.string().min(1).max(200),
    whatChanged: z.array(z.string().min(1).max(300)).max(12),
    verified: runSummaryVerifiedSchema,
    leftOpen: z.array(z.string().min(1).max(300)).max(8).default([]),
    nextOffer: z.string().max(300).optional(),
    blockers: z.array(z.string().min(1).max(300)).max(6).default([]),
    reasonCodes: z.array(z.string().min(1).max(120)).min(1),
  })
  .strict();

export const runSummarySkippedSchema = z
  .object({
    schemaVersion: z.literal(1),
    kind: z.literal("skipped"),
    reasonCodes: z.array(z.string().min(1).max(120)).min(1),
  })
  .strict();

export const runSummaryOutputSchema = z.discriminatedUnion("kind", [
  runSummarySuccessSchema,
  runSummarySkippedSchema,
]);

export type RunSummaryOutput = z.infer<typeof runSummaryOutputSchema>;
