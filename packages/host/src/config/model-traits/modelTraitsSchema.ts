import { z } from 'zod';

/**
 * Wire and capability characteristics a provider or model family declares.
 * Values are data: each entry states a documented behavior, never a guess.
 */
export const modelTraitsSchema = z
  .object({
    supportsTools: z.boolean().optional(),
    supportsStructuredOutput: z.boolean().optional(),
    supportsReasoning: z.boolean().optional(),
    supportsForcedToolChoice: z.boolean().optional(),
    supportsPromptCaching: z.boolean().optional(),
    /** Body fields merged into a request that asks for reasoning off. */
    reasoningOffBody: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type ModelTraits = z.infer<typeof modelTraitsSchema>;

/** How a model-family entry recognizes a model id. Case-insensitive. */
export const modelFamilyMatchSchema = z.union([
  z.object({ modelIdPrefix: z.string().min(1) }).strict(),
  z.object({ modelIdIncludes: z.string().min(1) }).strict(),
]);

export type ModelFamilyMatch = z.infer<typeof modelFamilyMatchSchema>;

export const modelFamilyTraitsEntrySchema = z
  .object({
    id: z.string().min(1),
    match: modelFamilyMatchSchema,
    traits: modelTraitsSchema,
  })
  .strict();

export type ModelFamilyTraitsEntry = z.infer<
  typeof modelFamilyTraitsEntrySchema
>;
