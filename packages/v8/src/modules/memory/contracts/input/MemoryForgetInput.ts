import { z } from "zod";

import { MEMORY_SCHEMA_VERSION } from "../../constants";
import { memoryScopeSchema } from "../output/MemoryFact";

export const memoryForgetInputSchema = z
  .object({
    schemaVersion: z.literal(MEMORY_SCHEMA_VERSION),
    scope: memoryScopeSchema,
    /** Forget one fact by id. */
    id: z.string().min(1).optional(),
    /** Forget facts that cite any of these source ids. */
    sourceIds: z.array(z.string().min(1)).max(32).optional(),
    now: z.string().datetime().optional(),
    /** Forget unused finish residue older than the hygiene window. */
    pruneResidue: z.boolean().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      !value.id &&
      (!value.sourceIds || value.sourceIds.length === 0) &&
      value.pruneResidue !== true
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "forget requires id or sourceIds.",
        path: ["id"],
      });
    }
  });

export type MemoryForgetInput = z.input<typeof memoryForgetInputSchema>;
export type MemoryForgetParsedInput = z.infer<typeof memoryForgetInputSchema>;
