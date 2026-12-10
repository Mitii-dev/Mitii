/**
 * Readonly ToolGrant surface for S3A.2 discovery pump (§6.2).
 * Never includes mutate / external side-effect tools.
 * W8b / D20: band ≥ medium may run non-mutating checks via run_readonly_command.
 */

import { DEFAULT_VERIFICATION_COMMAND_PREFIXES } from "../../../modules/decision-policy";
import type { GrantSurface } from "../../tools/CheckToolAgainstGrant";

/** Core dig tools — always available. */
export const DISCOVERY_CORE_TOOLS = [
  "read_file",
  "read_many_files",
  "list_directory",
  "directory_tree",
  "glob_files",
  "file_metadata",
  "search_files",
  "structural_search",
] as const;

/** Medium+ dig dry-run tool (non-mutating test/build/typecheck). */
export const DISCOVERY_DRY_RUN_TOOL = "run_readonly_command" as const;

/** Code navigation tools for symbol-level plan precision. */
export const DISCOVERY_NAVIGATION_TOOLS = [
  "goto_definition",
  "find_type_definition",
  "find_references",
  "hover_symbol",
  "document_symbol",
  "workspace_symbol",
  "find_implementation",
  "call_hierarchy",
] as const;

/** Other readonly tools that pin commands, impact, git state, and memory. */
export const DISCOVERY_PRECISION_TOOLS = [
  ...DISCOVERY_NAVIGATION_TOOLS,
  "read_diagnostics",
  "analyze_change_impact",
  "plan_check_change_impact",
  "read_package_scripts",
  "read_git_status",
  "read_git_log",
  "read_git_show",
  "read_git_branches",
  "describe_tool",
  "memory_graph_search",
  "memory_graph_open",
] as const;

/** Full default surface (includes dry-run tool) — used when band allows. */
export const DISCOVERY_TOOLS = [
  ...DISCOVERY_CORE_TOOLS,
  ...DISCOVERY_PRECISION_TOOLS,
  DISCOVERY_DRY_RUN_TOOL,
] as const;

/**
 * Argv prefixes for dig dry-runs — verification toolchain only (cache/artifact
 * writes OK under tool-runtime soft guard; no mutate MCP/format/codegen).
 */
export const DIG_DRY_RUN_COMMAND_PREFIXES = [
  ...DEFAULT_VERIFICATION_COMMAND_PREFIXES,
] as const;

export function allowsDiscoveryDryRunChecks(
  taskSize?: string,
): boolean {
  const size = (taskSize ?? "small").trim().toLowerCase();
  return size === "medium" || size === "large" || size === "xlarge";
}

export function buildReadonlyDiscoveryGrant(input?: {
  readPaths?: readonly string[];
  allowedTools?: readonly string[];
  /** Officer taskSize — medium+ unlocks dig dry-run checks (D20). */
  taskSize?: string;
  /** Explicit override; default derives from taskSize. */
  allowDryRunChecks?: boolean;
}): GrantSurface {
  const allowDryRun =
    input?.allowDryRunChecks ?? allowsDiscoveryDryRunChecks(input?.taskSize);
  const tools = input?.allowedTools?.length
    ? [...input.allowedTools]
    : allowDryRun
      ? [...DISCOVERY_TOOLS]
      : [...DISCOVERY_CORE_TOOLS, ...DISCOVERY_PRECISION_TOOLS];

  return {
    allowedTools: tools,
    maximumWorkspaceEffect: "read",
    allowedEffects: tools.includes(DISCOVERY_DRY_RUN_TOOL)
      ? ["workspace_read", "process_execute"]
      : ["workspace_read"],
    readPaths: [...(input?.readPaths ?? ["."])],
    writePaths: [],
    ...(tools.includes(DISCOVERY_DRY_RUN_TOOL)
      ? {
          commandRules: [
            {
              prefixes: [...DIG_DRY_RUN_COMMAND_PREFIXES],
              allowShellMetacharacters: false,
            },
          ],
        }
      : {}),
  };
}
