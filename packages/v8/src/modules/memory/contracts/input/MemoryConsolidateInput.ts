import { z } from "zod";

import { MEMORY_SCHEMA_VERSION } from "../../constants";
import { memoryScopeSchema } from "../output/MemoryFact";

export const memoryConsolidateInputSchema = z
  .object({
    schemaVersion: z.literal(MEMORY_SCHEMA_VERSION),
    scope: memoryScopeSchema,
    now: z.string().datetime().optional(),
  })
  .strict();

export type MemoryConsolidateInput = z.input<
  typeof memoryConsolidateInputSchema
>;
export type MemoryConsolidateParsedInput = z.infer<
  typeof memoryConsolidateInputSchema
>;
