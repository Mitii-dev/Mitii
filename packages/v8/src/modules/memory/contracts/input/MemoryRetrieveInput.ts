import { z } from "zod";

import { MEMORY_SCHEMA_VERSION } from "../../constants";
import {
  DEFAULT_MAX_MEMORY_FACTS,
  DEFAULT_MEMORY_BUDGET_TOKENS,
} from "../../defaults";
import { memoryScopeSchema } from "../output/MemoryFact";

export const memoryRetrieveInputSchema = z
  .object({
    schemaVersion: z.literal(MEMORY_SCHEMA_VERSION),
    query: z.string().min(1),
    scope: memoryScopeSchema,
    /** Caller identity for privacy filtering of private facts. */
    requesterUserId: z.string().min(1).optional(),
    budgetTokens: z
      .number()
      .int()
      .positive()
      .default(DEFAULT_MEMORY_BUDGET_TOKENS),
    maxFacts: z.number().int().positive().default(DEFAULT_MAX_MEMORY_FACTS),
    now: z.string().datetime().optional(),
    /** Workspace-relative file targets from Request Understanding. */
    fileTargets: z.array(z.string().min(1)).default([]),
    /** Extra concept tokens to union into the retrieve query. */
    concepts: z.array(z.string().min(1)).default([]),
    /** Optional run id recorded on access touch. */
    runId: z.string().min(1).optional(),
    origin: z.enum(["user", "automation", "delegated"]).default("user"),
    /** Hosts record access only after final prompt inclusion. */
    deferAccess: z.boolean().default(false),
    signal: z.custom<AbortSignal>(value => value !== null && typeof value === "object" &&
      "aborted" in value && "addEventListener" in value).optional(),
    /**
     * `layered` partitions selected memory into L1 index clips (~30%),
     * L2 timeline (~30%), and L3 full facts (~40%). Default retrieve
     * remains a flat instruction list.
     */
    mode: z.enum(["default", "layered"]).default("default"),
    /** Live file hashes used to flag stale anchored notes. */
    fileHashes: z.record(z.string(), z.string()).optional(),
    /** Current route, used to prefer layout and procedure facts while planning. */
    route: z.string().min(1).max(64).optional(),
  })
  .strict();

export type MemoryRetrieveInput = z.input<typeof memoryRetrieveInputSchema>;
export type MemoryRetrieveParsedInput = z.infer<
  typeof memoryRetrieveInputSchema
>;
