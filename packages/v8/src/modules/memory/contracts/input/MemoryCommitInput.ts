import { z } from "zod";

import { MEMORY_SCHEMA_VERSION } from "../../constants";
import { DEFAULT_MEMORY_IMPORTANCE } from "../../defaults";
import {
  memoryFactTypeSchema,
  memoryScopeSchema,
} from "../output/MemoryFact";

export const memoryCommitInputSchema = z
  .object({
    schemaVersion: z.literal(MEMORY_SCHEMA_VERSION),
    content: z.string().min(1),
    scope: memoryScopeSchema,
    tags: z.array(z.string().min(1)).default([]),
    privacy: z.enum(["private", "shareable"]).default("private"),
    source: z.string().min(1).default("user"),
    /** Explicit expiry; otherwise policy default retention applies. */
    expiresAt: z.string().datetime().optional(),
    now: z.string().datetime().optional(),
    type: memoryFactTypeSchema.default("fact"),
    title: z.string().min(1).optional(),
    concepts: z.array(z.string().min(1)).default([]),
    files: z.array(z.string().min(1)).default([]),
    importance: z
      .number()
      .int()
      .min(1)
      .max(10)
      .default(DEFAULT_MEMORY_IMPORTANCE),
    sourceIds: z.array(z.string().min(1)).default([]),
    /** Explicit correction target; similarity alone never supersedes a fact. */
    replacesId: z.string().min(1).optional(),
    pinned: z.boolean().optional(),
    claimKey: z.string().min(1).max(512).optional(),
    evidence: z.array(z.object({
      id: z.string().min(1),
      kind: z.enum(["user_statement", "tool_result", "verification", "repository"]),
      verified: z.boolean().default(false),
    }).strict()).max(32).optional(),
    applicability: z.object({
      fileHashes: z.record(z.string(), z.string().regex(/^[a-f0-9]{64}$/)),
    }).strict().optional(),
  })
  .strict();

export type MemoryCommitInput = z.input<typeof memoryCommitInputSchema>;
export type MemoryCommitParsedInput = z.infer<typeof memoryCommitInputSchema>;
