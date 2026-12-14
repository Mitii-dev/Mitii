import { describe, expect, it } from 'vitest';

import { appendActivity, runEventToActivity } from '../src/shared/activity.js';
import type { DesktopActivityItem } from '../src/shared/activity.js';
import { lastCommandRuns } from '../src/renderer/chat/commandRuns.js';

const at = new Date().toISOString();

function runTool(
  list: DesktopActivityItem[],
  callId: string,
  toolName: string,
  effect: string,
  summary: string,
  status: string,
  reasonCode?: string,
): DesktopActivityItem[] {
  let next = list;
  for (const event of [
    { type: 'tool_started', callId, toolName, effect, summary, at },
    {
      type: 'tool_completed',
      callId,
      toolName,
      effect,
      summary,
      status,
      ...(reasonCode ? { reasonCode } : {}),
      at,
    },
  ]) {
    next = appendActivity(next, runEventToActivity(event)!);
  }
  return next;
}

describe('lastCommandRuns', () => {
  it('returns only process calls, newest three, oldest first', () => {
    let list: DesktopActivityItem[] = [];
    list = runTool(list, 'a', 'read_file', 'read', 'path=README.md', 'succeeded');
    for (const n of [1, 2, 3, 4]) {
      list = runTool(list, `c${n}`, 'run_command', 'process', `argv="job ${n}"`, 'succeeded');
    }
    list = runTool(list, 'z', 'apply_patch', 'mutate', 'path=a.ts', 'succeeded');
    const runs = lastCommandRuns(list);
    expect(runs.map((run) => run.command)).toEqual([
      'argv="job 2"',
      'argv="job 3"',
      'argv="job 4"',
    ]);
  });

  it('reports failure and the engine reason', () => {
    const list = runTool([], 'c', 'run_command', 'process', 'argv="x"', 'failed', 'timeout');
    expect(lastCommandRuns(list)).toMatchObject([
      { outcome: 'failed', reason: 'timeout' },
    ]);
  });

  it('keeps live output of a command and ignores events with no effect', () => {
    let list = runTool([], 'c', 'run_command', 'process', 'argv="x"', 'succeeded');
    list = appendActivity(
      list,
      runEventToActivity({ type: 'tool_output', callId: 'c', stream: 'stdout', text: 'hi\n', at })!,
    );
    list = runTool(list, 'd', 'legacy_tool', '', 'q', 'succeeded');
    const runs = lastCommandRuns(list);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.output[0]!.text).toBe('hi\n');
  });

  it('is empty when the turn ran no command', () => {
    expect(
      lastCommandRuns(runTool([], 'a', 'read_file', 'read', 'p', 'succeeded')),
    ).toEqual([]);
  });

  it('treats output for an unseen call as a command', () => {
    const list = appendActivity(
      [],
      runEventToActivity({ type: 'tool_output', callId: 'r', stream: 'stdout', text: 'x', at })!,
    );
    expect(lastCommandRuns(list)).toHaveLength(1);
  });
});
