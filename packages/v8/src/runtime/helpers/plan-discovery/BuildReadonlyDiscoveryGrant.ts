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

/** Full default surface (includes dry-run tool) — used when band allows. */
export const DISCOVERY_TOOLS = [
  ...DISCOVERY_CORE_TOOLS,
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
      : [...DISCOVERY_CORE_TOOLS];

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
