import type { ModelFamilyTraitsEntry } from './modelTraitsSchema.js';

/**
 * Model-family traits that hold on every provider serving the model.
 * Entries override provider traits; later entries override earlier ones.
 */
export const MODEL_FAMILY_TRAITS: readonly ModelFamilyTraitsEntry[] = [];
