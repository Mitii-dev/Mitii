import { MODEL_FAMILY_TRAITS } from './modelFamilyTraits.js';
import {
  modelFamilyTraitsEntrySchema,
  modelTraitsSchema,
  type ModelFamilyMatch,
  type ModelFamilyTraitsEntry,
  type ModelTraits,
} from './modelTraitsSchema.js';
import { PROVIDER_TRAITS } from './providerTraits.js';

export interface ResolveModelTraitsInput {
  presetId?: string;
  model?: string;
  /** Override tables (tests, hosts with their own catalogs). */
  providerTraits?: Readonly<Record<string, ModelTraits>>;
  modelFamilyTraits?: readonly ModelFamilyTraitsEntry[];
}

/** Provider traits, then matching model-family traits, validated. */
export function resolveModelTraits(input: ResolveModelTraitsInput): ModelTraits {
  const providers = input.providerTraits ?? PROVIDER_TRAITS;
  const families = input.modelFamilyTraits ?? MODEL_FAMILY_TRAITS;
  const provider = input.presetId ? providers[input.presetId] : undefined;
  const model = input.model?.trim().toLowerCase() ?? '';

  let merged: ModelTraits = { ...(provider ?? {}) };
  if (model) {
    for (const rawEntry of families) {
      const entry = modelFamilyTraitsEntrySchema.parse(rawEntry);
      if (matchesModel(entry.match, model)) {
        merged = { ...merged, ...entry.traits };
      }
    }
  }
  if (provider?.reasoningOffBody) {
    merged = { ...merged, reasoningOffBody: provider.reasoningOffBody };
  }
  return modelTraitsSchema.parse(merged);
}

function matchesModel(match: ModelFamilyMatch, model: string): boolean {
  if ('modelIdPrefix' in match) {
    return model.startsWith(match.modelIdPrefix.toLowerCase());
  }
  return model.includes(match.modelIdIncludes.toLowerCase());
}
