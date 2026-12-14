import { describe, expect, it } from 'vitest';

import { AGENT_ENGINE_SCHEMA_VERSION } from '@mitii/sdk';
import type { AgentRunResult, TaskList } from '@mitii/sdk';

import { parseCliArgs } from '../src/cli.js';
import { resolveCampaignSurface } from '@mitii/sdk';
import { formatRunOffer, formatTaskList } from '../src/runReport.js';
import {
  CLI_SESSION_CARRY_LIMITS,
  nextCliSessionCarry,
  resolveCliSessionCarryLimits,
} from '../src/sessionCarry.js';

const list: TaskList = {
  schemaVersion: 1,
  source: 'agent',
  items: [
    { id: 'one', title: 'Read module', status: 'done' },
    { id: 'two', title: 'Write fix', status: 'active' },
    { id: 'three', title: 'Add test', status: 'pending' },
  ],
};

function completedResult(taskList?: TaskList): AgentRunResult {
  return {
    schemaVersion: AGENT_ENGINE_SCHEMA_VERSION,
    runId: 'run_1',
    requestId: 'req_1',
    status: 'completed',
    answer: 'Finished the first slice.',
    reasonCodes: ['run_started'],
    warnings: [],
    usage: { modelCalls: 1, toolCalls: 1, loopIterations: 1 },
    durationMs: 4,
    ...(taskList ? { taskList } : {}),
  };
}

describe('CLI task list rendering', () => {
  it('prints phase progress from host phase evidence and hides the todo list', () => {
    const lines = formatTaskList(list, 'agent', {
      activePhaseId: 'phase-change',
      completedPhaseIds: ['phase-discover'],
      phaseStatus: 'running',
      phases: [
        { id: 'phase-discover', name: 'Discover', status: 'done' },
        { id: 'phase-change', name: 'Change', status: 'active' },
        { id: 'phase-verify', name: 'Verify', status: 'pending' },
      ],
    });
    expect(lines[0]).toBe('[phase] 2/3 Change');
    expect(lines.join('\n')).toContain('done Discover');
    expect(lines.join('\n')).toContain('active Change');
    expect(lines.join('\n')).not.toContain('Write fix');
    expect(formatTaskList(list)).toEqual([]);
  });

  it('names a paused phase without striking it done', () => {
    const lines = formatTaskList(list, 'agent', {
      activePhaseId: 'phase-change',
      completedPhaseIds: [],
      phaseStatus: 'paused',
      phases: [
        { id: 'phase-change', name: 'Change', status: 'paused' },
        { id: 'phase-verify', name: 'Verify', status: 'pending' },
      ],
    });
    expect(lines[0]).toBe('[phase] 1/2 Change paused');
    expect(lines.join('\n')).toContain('paused Change');
  });

  it('hides campaign offers in ask mode even with an open desk', () => {
    const sticky = completedResult(list);
    sticky.nextAction = {
      kind: 'continue_checklist',
      prompt: 'Continue with plan item 2/3: Write fix',
    };
    expect(formatRunOffer(sticky, 'ask')).toEqual([]);
    expect(formatTaskList(list, 'ask')).toEqual([]);
    expect(
      resolveCampaignSurface({ mode: 'ask', taskList: list }).allowCarryDesk,
    ).toBe(false);
  });

  it('hides weak path-dump desks and surfaces Fix verification via resolveRunOffer', () => {
    expect(
      formatTaskList({
        schemaVersion: 1,
        source: 'plan',
        items: [
          { id: 'a', title: '`folders` and `folders/files`', status: 'pending' },
        ],
      }),
    ).toEqual([]);
    const repair = completedResult({
      schemaVersion: 1,
      title: 'Verification repair',
      source: 'agent',
      items: [
        {
          id: 'repair_fix',
          title: 'Verification failed · suite',
          status: 'active',
        },
        {
          id: 'repair_reverify',
          title: 'Re-run verification',
          status: 'pending',
        },
      ],
    });
    repair.nextAction = {
      kind: 'verify_repair',
      prompt: 'Fix verification for suite',
    };
    const offerLines = formatRunOffer(repair);
    expect(offerLines.join('\n')).toContain('Fix verification');
    expect(offerLines.join('\n')).not.toContain('Continue —');
  });

  it('parses --mode for ask and session', () => {
    expect(
      parseCliArgs(['node', 'mitii', 'ask', 'fix auth', '--mode', 'agent']).mode,
    ).toBe('agent');
    expect(
      parseCliArgs(['node', 'mitii', 'session', '--mode', 'plan']).mode,
    ).toBe('plan');
  });
});

describe('CLI session Window Budget carry', () => {
  it('derives larger carry ceilings from a wide context window', () => {
    const compact = resolveCliSessionCarryLimits(8_192);
    const wide = resolveCliSessionCarryLimits(200_000);
    expect(wide.maxMessages).toBeGreaterThanOrEqual(compact.maxMessages);
    expect(wide.maxCharsPerMessage).toBeGreaterThanOrEqual(
      compact.maxCharsPerMessage,
    );
    expect(CLI_SESSION_CARRY_LIMITS.maxMessages).toBeGreaterThan(20);
  });

  it('clips appended turns using derived Window Budget limits', () => {
    const longAnswer = 'a'.repeat(50_000);
    const next = nextCliSessionCarry({
      mode: 'ask',
      conversation: [],
      prompt: 'summarize',
      result: {
        ...completedResult(),
        answer: longAnswer,
      },
      contextWindowTokens: 8_192,
    });
    const limits = resolveCliSessionCarryLimits(8_192);
    expect(next.conversation[1]?.content.length).toBeLessThanOrEqual(
      limits.maxCharsPerMessage,
    );
  });
});

describe('CLI session task carry', () => {
  it('carries the live list across agent turns without stamping remaining done', () => {
    const next = nextCliSessionCarry({
      mode: 'agent',
      conversation: [],
      prompt: 'continue',
      result: completedResult(list),
    });
    expect(next.taskList?.items.map((item) => item.status)).toEqual([
      'done',
      'active',
      'pending',
    ]);
    expect(next.conversation).toEqual([
      { role: 'user', content: 'continue' },
      { role: 'assistant', content: 'Finished the first slice.' },
    ]);
  });

  it('does not carry weak path-dump desks into the next agent turn', () => {
    const weak: TaskList = {
      schemaVersion: 1,
      source: 'plan',
      items: [
        { id: 'a', title: '`folders` and `folders/files`', status: 'pending' },
      ],
    };
    expect(
      nextCliSessionCarry({
        mode: 'agent',
        conversation: [],
        prompt: 'continue',
        result: completedResult(weak),
      }).taskList,
    ).toBeUndefined();
  });

  it('drops the list when agent clears it and does not carry into ask or plan', () => {
    expect(
      nextCliSessionCarry({
        mode: 'agent',
        conversation: [],
        taskList: list,
        prompt: 'all done?',
        result: completedResult(),
      }).taskList,
    ).toBeUndefined();
    expect(
      nextCliSessionCarry({
        mode: 'ask',
        conversation: [],
        taskList: list,
        prompt: 'what is 2+2?',
        result: completedResult(list),
      }).taskList,
    ).toBeUndefined();
    expect(
      nextCliSessionCarry({
        mode: 'plan',
        conversation: [],
        prompt: 'plan the change',
        result: completedResult(list),
      }).taskList,
    ).toBeUndefined();
  });
});
