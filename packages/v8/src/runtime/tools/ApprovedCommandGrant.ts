import type { GrantSurface } from "./CheckToolAgainstGrant";
import { capApprovedArgvRows } from "./RememberApprovedCommands";

/**
 * Single-call authority for exactly one argv, whatever the run's own grant
 * listed. A program run is a process effect that may also write the
 * workspace, so the authority covers both.
 */
export function withApprovedCommand(
  grant: GrantSurface,
  toolId: string,
  argv: readonly string[],
): GrantSurface {
  return {
    ...grant,
    allowedTools: [...new Set([...(grant.allowedTools ?? []), toolId])],
    allowedEffects: [
      ...new Set([
        ...(grant.allowedEffects ?? []),
        "process_execute",
        "workspace_write",
      ]),
    ],
    maximumWorkspaceEffect: "write",
    approvedCommands: capApprovedArgvRows([
      ...(grant.approvedCommands ?? []),
      argv,
    ]),
  };
}
