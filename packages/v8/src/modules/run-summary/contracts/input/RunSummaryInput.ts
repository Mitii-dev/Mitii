import { z } from "zod";

export const runSummaryVerifyEvidenceSchema = z
  .object({
    note: z.string().max(2000).optional(),
    command: z.string().max(500).optional(),
    outcome: z
      .enum(["passed", "failed", "could_not_run", "ran_unknown"])
      .optional(),
    passed: z.number().int().nonnegative().optional(),
    failed: z.number().int().nonnegative().optional(),
    skipped: z.number().int().nonnegative().optional(),
    total: z.number().int().nonnegative().optional(),
  })
  .strict();

export const runSummaryInputSchema = z
  .object({
    schemaVersion: z.literal(1),
    userGoal: z.string().min(1).max(4000),
    route: z.string().min(1).max(64).optional(),
    mode: z.enum(["ask", "plan", "agent"]),
    maximumWorkspaceEffect: z.enum(["read", "write", "none"]).optional(),
    changedFiles: z.array(z.string().min(1).max(500)).max(64).default([]),
    toolSummaries: z
      .array(
        z
          .object({
            toolId: z.string().min(1).max(120),
            status: z.string().min(1).max(64),
            summary: z.string().max(500).optional(),
            exitCode: z.number().int().optional(),
          })
          .strict(),
      )
      .max(48)
      .default([]),
    verify: runSummaryVerifyEvidenceSchema.optional(),
    openTitles: z.array(z.string().min(1).max(200)).max(12).default([]),
    draftAnswer: z.string().max(12000).optional(),
  })
  .strict();

export type RunSummaryInput = z.infer<typeof runSummaryInputSchema>;
