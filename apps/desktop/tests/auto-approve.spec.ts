import { describe, expect, it } from 'vitest';

import { shouldAutoApproveTool } from '../src/renderer/chat/autoApprove.js';
import type { DesktopSuspension } from '../src/shared/suspension.js';

const tool: DesktopSuspension = {
  runId: 'r1',
  kind: 'approval_required',
  rationale: 'write file',
  approval: { approvalId: 'a1', toolName: 'write_file', callId: 'c1' },
};

describe('shouldAutoApproveTool', () => {
  it('approves pending tool calls only in Full access', () => {
    expect(shouldAutoApproveTool(tool, 'pilot')).toBe(true);
    expect(shouldAutoApproveTool(tool, 'guided')).toBe(false);
    expect(shouldAutoApproveTool(tool, 'safe')).toBe(false);
  });

  it('never auto-approves plans, clarifications, grants or stall walls', () => {
    for (const kind of [
      'plan_approval_required',
      'clarification_required',
      'grant_expansion_required',
      'continue_required',
    ]) {
      expect(shouldAutoApproveTool({ ...tool, kind }, 'pilot')).toBe(false);
    }
  });

  it('ignores suspensions without an approval id and null', () => {
    expect(shouldAutoApproveTool({ ...tool, approval: undefined }, 'pilot')).toBe(false);
    expect(shouldAutoApproveTool(null, 'pilot')).toBe(false);
  });
});
