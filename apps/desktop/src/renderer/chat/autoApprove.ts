/** Full-access auto-approval of pending tool approvals. */

import type { DesktopSuspension } from '../../shared/suspension.js';

const NON_TOOL_KINDS = new Set([
  'plan_approval_required',
  'clarification_required',
  'grant_expansion_required',
  'continue_required',
]);

/**
 * True when a suspension is a plain tool approval that Full access should
 * approve on the user's behalf (including when the mode was widened mid-run).
 * Plans, clarifications, grant expansions and stall walls always need a human.
 */
export function shouldAutoApproveTool(
  suspension: DesktopSuspension | null,
  approvalMode: string,
): suspension is DesktopSuspension & {
  approval: NonNullable<DesktopSuspension['approval']>;
} {
  if (approvalMode !== 'pilot' || !suspension) return false;
  if (NON_TOOL_KINDS.has(suspension.kind)) return false;
  return Boolean(suspension.approval?.approvalId);
}
