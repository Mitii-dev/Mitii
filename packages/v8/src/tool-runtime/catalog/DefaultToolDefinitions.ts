import type { RuntimeModelToolDefinition } from "../internal/modelToolDefinitions";
import {
  listBuiltinMutationModelToolDefinitions,
  listBuiltinReadOnlyModelToolDefinitions,
} from "../registry";

/**
 * Default JSON tool schemas for grant-filtered prompt attachment.
 * Generated from Tool Runtime registered definitions.
 */
export const DEFAULT_READ_ONLY_TOOL_DEFINITIONS: readonly RuntimeModelToolDefinition[] =
  listBuiltinReadOnlyModelToolDefinitions();

export const DEFAULT_MUTATION_TOOL_DEFINITIONS: readonly RuntimeModelToolDefinition[] =
  listBuiltinMutationModelToolDefinitions();

export const DEFAULT_TOOL_DEFINITIONS: readonly RuntimeModelToolDefinition[] = [
  ...DEFAULT_READ_ONLY_TOOL_DEFINITIONS,
  ...DEFAULT_MUTATION_TOOL_DEFINITIONS,
];
