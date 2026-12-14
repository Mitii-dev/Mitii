import { describe, expect, it } from 'vitest';

import type { DesktopActivityItem } from '../src/shared/activity.js';
import {
  commandText,
  describeActivityRow,
  parseSummaryArgs,
  splitPath,
} from '../src/renderer/chat/activityView.js';

function tool(overrides: Partial<DesktopActivityItem>): DesktopActivityItem {
  return {
    id: 't1',
    at: 1,
    kind: 'tool',
    title: 'tool',
    status: 'done',
    ...overrides,
  };
}

describe('parseSummaryArgs', () => {
  it('reads bare and quoted values', () => {
    expect(
      parseSummaryArgs('path=packages/a.js lines=100-120 note="two words"'),
    ).toEqual({ path: 'packages/a.js', lines: '100-120', note: 'two words' });
  });
  it('is empty for no summary', () => {
    expect(parseSummaryArgs(undefined)).toEqual({});
  });
});

describe('commandText', () => {
  it('takes everything after argv=, unquoted', () => {
    expect(commandText('argv="ls packages/runner/test"')).toBe('ls packages/runner/test');
    expect(commandText('argv="grep -rn "cases" src"')).toBe('grep -rn "cases" src');
  });
  it('falls back to the raw preview', () => {
    expect(commandText('pnpm test')).toBe('pnpm test');
  });
});

describe('describeActivityRow', () => {
  it('shows commands as terminal lines with output line count', () => {
    const view = describeActivityRow(
      tool({
        toolName: 'run_readonly_command',
        effect: 'process',
        summary: 'argv="ls packages/runner/test"',
        output: [{ stream: 'stdout', text: 'a\nb\nc\nd\n' }],
      }),
    );
    expect(view).toMatchObject({
      kind: 'command',
      command: 'ls packages/runner/test',
      outcome: 'ok',
      outputLines: 4,
    });
  });

  it('flags failed and running commands', () => {
    expect(
      describeActivityRow(
        tool({ toolName: 'run_command', status: 'failed', reasonCode: 'timeout', summary: 'argv="sleep 9"' }),
      ),
    ).toMatchObject({ kind: 'command', outcome: 'failed', reason: 'timeout' });
    expect(
      describeActivityRow(tool({ toolName: 'run_command', status: 'running', summary: 'argv="x"' })),
    ).toMatchObject({ outcome: 'running' });
  });

  it('phrases file reads with the line range as an extra', () => {
    const view = describeActivityRow(
      tool({
        toolName: 'read_file',
        summary: 'path=packages/runner/src/loader.js lines=100-120',
        paths: ['packages/runner/src/loader.js'],
      }),
    );
    expect(view).toMatchObject({
      kind: 'action',
      verb: 'Read',
      glyph: 'file',
      targets: ['packages/runner/src/loader.js'],
      extras: ['lines 100-120'],
    });
  });

  it('phrases patches by their paths and hides false flags', () => {
    const view = describeActivityRow(
      tool({
        toolName: 'read_git_status',
        summary: 'paths=package.json includeDiff=true staged=false',
        paths: ['package.json'],
      }),
    );
    expect(view).toMatchObject({ verb: 'Git status', extras: ['includeDiff'] });
    expect(
      describeActivityRow(tool({ toolName: 'apply_patch', paths: ['a.js'], summary: 'paths=a.js' })),
    ).toMatchObject({ verb: 'Edited', glyph: 'edit', targets: ['a.js'] });
  });

  it('uses a search subject and recovers the tool from legacy titles', () => {
    expect(
      describeActivityRow(tool({ title: 'search_files · pattern=TaskSchema', summary: 'pattern=TaskSchema' })),
    ).toMatchObject({ verb: 'Searched', subject: 'TaskSchema', extras: [] });
    expect(describeActivityRow(tool({ title: 'Apply patch · a.js', paths: ['a.js'] }))).toMatchObject({
      verb: 'Edited',
    });
  });

  it('humanizes unknown tools', () => {
    expect(
      describeActivityRow(tool({ toolName: 'record_phase_outcome', summary: 'phase=plan' })),
    ).toMatchObject({ verb: 'Record phase outcome', glyph: 'tool', extras: ['phase plan'] });
  });

  it('condenses token and task bookkeeping', () => {
    expect(
      describeActivityRow({
        id: 'm', at: 1, kind: 'info', title: 'Tokens · turn 4', detail: '↑16,356 · ↓107', status: 'done',
      }),
    ).toEqual({ kind: 'meta', label: 'Turn 4', chips: ['↑16k', '↓107'], tone: 'neutral' });
    expect(
      describeActivityRow({
        id: 'm', at: 1, kind: 'info', title: 'Tokens · turn 5 truncated', detail: '↑900 · ↓2,500', status: 'failed',
      }),
    ).toMatchObject({ label: 'Turn 5 truncated', chips: ['↑900', '↓2.5k'], tone: 'warn' });
    expect(
      describeActivityRow({ id: 'm', at: 1, kind: 'info', title: 'Tasks', detail: '4/6 complete' }),
    ).toMatchObject({ kind: 'meta', progress: { done: 4, total: 6 } });
  });

  it('leaves thinking and warnings to the plain layout', () => {
    expect(describeActivityRow({ id: 'w', at: 1, kind: 'warning', title: 'Warning' })).toBeNull();
    expect(describeActivityRow({ id: 'k', at: 1, kind: 'thinking', title: 'Thinking' })).toBeNull();
  });
});

describe('splitPath', () => {
  it('separates directory and file name', () => {
    expect(splitPath('a/b/c.js')).toEqual({ dir: 'a/b', name: 'c.js' });
    expect(splitPath('package.json')).toEqual({ dir: '', name: 'package.json' });
  });
});
