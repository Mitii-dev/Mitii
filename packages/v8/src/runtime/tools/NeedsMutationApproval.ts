import {
  COMMAND_RISK_REQUIRES_APPROVAL,
  type CommandRisk,
} from "../../modules/decision-policy";
import type { GrantSurface } from "./CheckToolAgainstGrant";
import type { ToolEffectClass } from "./ClassifyToolEffect";
import { grantHasApprovedArgv } from "./RememberApprovedCommands";

/** High-impact mutates that Guided (when_required) still pauses on. */
const HIGH_IMPACT_MUTATE = new Set([
  "delete_file",
  "delete_directory",
  "rename_file",
  "run_mutating_command",
]);

/**
 * Whether a call must pause for host approval under the grant.
 * - `never` (Full access / pilot) → execute
 * - `every_mutation` (Ask for approval / safe) → suspend every mutate and
 *   every process run (a program can change anything the user can)
 * - `when_required` (Approve for me / guided) → auto-approve routine
 *   writes (apply_patch) and routine commands; still pause on high-impact
 *   deletes/renames and destructive, outside-workspace, or critical commands,
 *   except deleting a file this run created itself
 * - `never` (Full access) → everything runs except commands that leave the
 *   workspace or are critical
 */
export function needsMutationApproval(params: {
  effect: ToolEffectClass;
  grant: GrantSurface;
  toolId?: string;
  /** Delete whose target this run created itself (scratch cleanup). */
  runCreatedTarget?: boolean;
  /**
   * What the command is about to do (see `classifyCommandRisk`). When known,
   * it decides program runs in every mode: routine work flows, destructive
   * work waits in Approve-for-me, and anything that leaves the workspace or
   * is privileged waits everywhere except where the table says otherwise.
   */
  commandRisk?: CommandRisk;
  /** Exact argv already approved earlier in this run. */
  commandArgv?: readonly string[];
}): boolean {
  if (params.effect !== "mutate" && params.effect !== "process") return false;
  if (grantHasApprovedArgv(params.grant, params.commandArgv)) return false;
  const mode = params.grant.approvalMode ?? "never";
  if (mode === "every_mutation") return true;
  if (params.effect === "process" && params.commandRisk) {
    return COMMAND_RISK_REQUIRES_APPROVAL[mode][params.commandRisk];
  }
  if (params.effect === "process" || params.runCreatedTarget) return false;
  // Deleting or moving files is the same "destructive" class commands use.
  if (params.toolId && HIGH_IMPACT_MUTATE.has(params.toolId)) {
    return COMMAND_RISK_REQUIRES_APPROVAL[mode].destructive;
  }
  return false;
}
