import { describe, expect, it } from 'vitest';

import {
  appendActivity,
  appendToolOutput,
  runEventToActivity,
  TOOL_OUTPUT_MAX_CHARS,
} from '../src/shared/activity.js';

describe('runEventToActivity', () => {
  it('maps tool and context events', () => {
    const tool = runEventToActivity({
      type: 'tool_started',
      toolName: 'read_file',
      summary: 'path=README.md',
      at: new Date().toISOString(),
    });
    expect(tool?.kind).toBe('tool');
    expect(tool?.title).toContain('read_file');
    expect(tool?.title).toContain('path=README.md');
    expect(tool?.detail).toBe('path=README.md');

    const failed = runEventToActivity({
      type: 'tool_completed',
      toolName: 'glob_files',
      summary: 'pattern=**/*.ts',
      status: 'failed',
      reasonCode: 'path_not_found',
      at: new Date().toISOString(),
    });
    expect(failed?.title).toMatch(/^Failed glob_files/);
    expect(failed?.detail).toContain('pattern=**/*.ts');
    expect(failed?.detail).toContain('path_not_found');

    const ctx = runEventToActivity({
      type: 'context_ready',
      blockCount: 3,
      selectedItems: 2,
      at: new Date().toISOString(),
    });
    expect(ctx?.kind).toBe('context');
  });

  it('skips content model_delta (answer stream)', () => {
    expect(
      runEventToActivity({
        type: 'model_delta',
        kind: 'content',
        preview: 'hello',
        at: new Date().toISOString(),
      }),
    ).toBeNull();
  });

  it('collapses duplicate Verifying stage rows into one', () => {
    const started = runEventToActivity({
      type: 'stage_started',
      stage: 'verifying',
      at: new Date().toISOString(),
    })!;
    const again = runEventToActivity({
      type: 'stage_started',
      stage: 'verifying',
      at: new Date().toISOString(),
    })!;
    const done = runEventToActivity({
      type: 'stage_completed',
      stage: 'verifying',
      at: new Date().toISOString(),
    })!;
    const merged = appendActivity(
      appendActivity(appendActivity([], started), again),
      done,
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]?.title).toBe('Verifying...');
    expect(merged[0]?.status).toBe('done');
  });

  it('merges consecutive thinking rows by concatenating detail', () => {
    const a = runEventToActivity({
      type: 'model_delta',
      kind: 'reasoning',
      preview: 'one',
      at: new Date().toISOString(),
    })!;
    const b = runEventToActivity({
      type: 'model_delta',
      kind: 'reasoning',
      preview: 'two',
      at: new Date().toISOString(),
    })!;
    const merged = appendActivity(appendActivity([], a), b);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.detail).toBe('onetwo');
  });
});

describe('live command output', () => {
  const at = new Date().toISOString();
  const started = (callId: string) =>
    runEventToActivity({
      type: 'tool_started',
      callId,
      toolName: 'run_command',
      summary: 'argv="pnpm test"',
      at,
    })!;
  const output = (callId: string, text: string, stream = 'stdout') =>
    runEventToActivity({ type: 'tool_output', callId, stream, text, at })!;

  it('attaches output to the running command row and keeps it on completion', () => {
    let list = appendActivity([], started('c1'));
    list = appendActivity(list, output('c1', 'one\n'));
    list = appendActivity(list, output('c1', 'two\n'));
    expect(list).toHaveLength(1);
    expect(list[0]!.output).toEqual([{ stream: 'stdout', text: 'one\ntwo\n' }]);

    const done = runEventToActivity({
      type: 'tool_completed',
      callId: 'c1',
      toolName: 'run_command',
      summary: 'argv="pnpm test"',
      status: 'succeeded',
      at,
    })!;
    list = appendActivity(list, done);
    expect(list).toHaveLength(1);
    expect(list[0]!.status).toBe('succeeded');
    expect(list[0]!.output?.[0]?.text).toBe('one\ntwo\n');
  });

  it('routes output by call id when two commands overlap', () => {
    let list = appendActivity([], started('a'));
    list = appendActivity(list, started('b'));
    list = appendActivity(list, output('a', 'for a'));
    expect(list.find((row) => row.callId === 'a')?.output).toHaveLength(1);
    expect(list.find((row) => row.callId === 'b')?.output).toBeUndefined();
  });

  it('keeps stdout and stderr as separate segments', () => {
    let list = appendActivity([], started('c1'));
    list = appendActivity(list, output('c1', 'ok'));
    list = appendActivity(list, output('c1', 'bad', 'stderr'));
    expect(list[0]!.output?.map((segment) => segment.stream)).toEqual([
      'stdout',
      'stderr',
    ]);
  });

  it('gives output for an unseen call a row of its own', () => {
    const list = appendActivity([], output('resumed', 'hello'));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'tool', status: 'running', callId: 'resumed' });
  });

  it('ignores empty output', () => {
    expect(
      runEventToActivity({ type: 'tool_output', callId: 'c', stream: 'stdout', text: '', at }),
    ).toBeNull();
  });

  it('drops the oldest text past the cap', () => {
    const merged = appendToolOutput(
      [{ stream: 'stdout', text: 'a'.repeat(TOOL_OUTPUT_MAX_CHARS) }],
      [{ stream: 'stdout', text: 'tail' }],
    );
    const total = merged.reduce((sum, segment) => sum + segment.text.length, 0);
    expect(total).toBe(TOOL_OUTPUT_MAX_CHARS);
    expect(merged.at(-1)!.text.endsWith('tail')).toBe(true);
  });
});

describe('tool rows keep the engine tool name', () => {
  it('carries toolName from start through completion', () => {
    const at = new Date().toISOString();
    const started = runEventToActivity({
      type: 'tool_started', callId: 'c1', toolName: 'read_file', summary: 'path=a.ts', at,
    })!;
    const done = runEventToActivity({
      type: 'tool_completed', callId: 'c1', toolName: 'read_file', summary: 'path=a.ts', status: 'succeeded', at,
    })!;
    expect(started.toolName).toBe('read_file');
    const merged = appendActivity(appendActivity([], started), done);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ toolName: 'read_file', status: 'succeeded' });
  });
});
