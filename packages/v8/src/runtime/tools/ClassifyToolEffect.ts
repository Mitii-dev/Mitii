import { WORKSPACE_MUTATION_TOOL_IDS } from "../../modules/decision-policy";

/**
 * Workspace mutation tools come from the decision-policy family table (the
 * single owner of tool families), so edits, deletes, and moves all produce
 * typed mutation evidence, approval checks, and phase-scope checks.
 * Legacy aliases stay for hosts that still emit them.
 */
const MUTATE_TOOLS = new Set<string>([
  ...WORKSPACE_MUTATION_TOOL_IDS,
  "write_file",
  "rename_file",
  "run_mutating_command",
]);

const EXTERNAL_TOOLS = new Set([
  "fetch_url",
  "http_request",
  "web_search",
]);

export type ToolEffectClass = "none" | "read" | "mutate" | "external";

/**
 * Classify a tool id into an effect class for grant checks.
 * Unknown tools default to read (deny still happens via allowedTools).
 */
export function classifyToolEffect(toolId: string): ToolEffectClass {
  if (MUTATE_TOOLS.has(toolId)) return "mutate";
  if (EXTERNAL_TOOLS.has(toolId)) return "external";
  return "read";
}
