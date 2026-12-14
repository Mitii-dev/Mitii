import { describe, expect, it } from 'vitest';

import { describeCommandApproval } from '../src/renderer/chat/commandApproval.js';
import type { DesktopSuspension } from '../src/shared/suspension.js';

function suspension(
  args: unknown,
  rationale?: string,
): DesktopSuspension {
  return {
    runId: 'r1',
    kind: 'approval_required',
    rationale: rationale ?? '',
    approval: { approvalId: 'a1', toolName: 'run_command', callId: 'c1', arguments: args },
  };
}

describe('describeCommandApproval', () => {
  const script =
    'cd /work/bench && grep -rn "cases" packages/runner/src scripts 2>/dev/null | grep -v node_modules';

  it('unwraps shell -lc scripts and strips the command from the rationale', () => {
    const view = describeCommandApproval(
      suspension(
        { argv: ['bash', '-lc', script] },
        `Approval required to run run_command (This command uses shell syntax the command policy blocks. Reads or writes a path outside the workspace. bash -lc ${script})`,
      ),
    );
    expect(view).toEqual({
      command: script,
      shell: 'bash',
      reasons: [
        'This command uses shell syntax the command policy blocks.',
        'Reads or writes a path outside the workspace.',
      ],
    });
  });

  it('joins plain argv with shell quoting and keeps cwd', () => {
    const view = describeCommandApproval(
      suspension({ argv: ['pnpm', 'test', '--filter', 'my pkg'], cwd: '/repo' }),
    );
    expect(view?.command).toBe("pnpm test --filter 'my pkg'");
    expect(view?.cwd).toBe('/repo');
    expect(view?.shell).toBeUndefined();
    expect(view?.reasons).toEqual([]);
  });

  it('accepts a command string', () => {
    expect(describeCommandApproval(suspension({ command: ' ls -la ' }))?.command).toBe('ls -la');
  });

  it('returns null for non-command approvals', () => {
    expect(describeCommandApproval(suspension({ path: 'a.ts', content: 'x' }))).toBeNull();
    expect(describeCommandApproval(suspension('raw'))).toBeNull();
    expect(describeCommandApproval(suspension({ argv: [] }))).toBeNull();
  });
});
