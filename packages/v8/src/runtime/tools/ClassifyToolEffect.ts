import { TOOL_EFFECT_CLASSES } from "../contracts/host/constants";
import {
  PROCESS_TOOL_IDS,
  WORKSPACE_MUTATION_TOOL_IDS,
} from "../../modules/decision-policy";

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

/**
 * Process tools run an arbitrary program. What they change is not known from
 * the tool call, so the runtime treats every successful run as a possible
 * workspace change instead of guessing from the command line.
 */
const PROCESS_TOOLS = new Set<string>(PROCESS_TOOL_IDS);

const EXTERNAL_TOOLS = new Set([
  "fetch_url",
  "http_request",
  "web_search",
]);

/**
 * - `read`     result depends only on workspace state; safe to cache.
 * - `mutate`   typed file mutation with checkpoint and path evidence.
 * - `process`  program execution; effect on workspace and world is unobserved.
 * - `external` network or remote side effect.
 */
export type ToolEffectClass = (typeof TOOL_EFFECT_CLASSES)[number];

/**
 * Classify a tool id into an effect class for grant checks.
 * Unknown tools default to read (deny still happens via allowedTools).
 */
export function classifyToolEffect(toolId: string): ToolEffectClass {
  if (MUTATE_TOOLS.has(toolId)) return "mutate";
  if (PROCESS_TOOLS.has(toolId)) return "process";
  if (EXTERNAL_TOOLS.has(toolId)) return "external";
  return "read";
}

/**
 * True when a call of this class can leave the workspace different from how
 * it found it: typed mutations and program execution.
 */
export function mayChangeWorkspace(effect: ToolEffectClass): boolean {
  return effect === "mutate" || effect === "process";
}
