import { describe, expect, it } from 'vitest';

import {
  buildConversationCarry,
  collectStructuredCarryFromThread,
  enrichAssistantCarryText,
} from '../src/shared/conversationCarry.js';
import { unionFileChanges } from '../src/shared/unionFileChanges.js';

describe('buildConversationCarry', () => {
  it('forwards prior turns so a choice like "1" keeps context', () => {
    const carried = buildConversationCarry({
      messages: [
        { role: 'user', text: 'List the tests' },
        {
          role: 'assistant',
          text: 'Here are options:\n1. Fix import\n2. Add spec\nWhich one?',
        },
      ],
      currentPrompt: '1',
      mode: 'ask',
    });

    expect(carried).toEqual([
      { role: 'user', content: 'List the tests' },
      {
        role: 'assistant',
        content: 'Here are options:\n1. Fix import\n2. Add spec\nWhich one?',
      },
    ]);
  });

  it('drops a trailing user turn that duplicates currentPrompt', () => {
    const carried = buildConversationCarry({
      messages: [
        { role: 'user', text: 'hello' },
        { role: 'assistant', text: 'hi' },
        { role: 'user', text: '1' },
      ],
      currentPrompt: '1',
      mode: 'ask',
    });

    expect(carried).toEqual([
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'hi' },
    ]);
  });

  it('includes structured handoff for agent mode when files changed', () => {
    const structured = collectStructuredCarryFromThread({
      messages: [
        {
          fileChanges: { files: [{ path: 'src/a.ts' }] },
          activity: [],
        },
      ],
    });
    const carried = buildConversationCarry({
      messages: [{ role: 'user', text: 'continue' }],
      currentPrompt: 'continue',
      mode: 'agent',
      structured,
    });

    expect(carried[0]?.role).toBe('user');
    expect(carried[0]?.content).toContain('<carry_handoff>');
    expect(carried[0]?.content).toContain('src/a.ts');
  });

  it('keeps long prior assistant findings in agent mode (no tight truncate)', () => {
    const findings = `# Security Audit\n\n${'Finding line.\n'.repeat(400)}`;
    const carried = buildConversationCarry({
      messages: [
        { role: 'user', text: 'identify security issues' },
        { role: 'assistant', text: findings },
      ],
      currentPrompt: 'fix the first finding',
      mode: 'agent',
    });

    const assistant = carried.find((m) => m.role === 'assistant');
    expect(assistant?.content).toContain('Security Audit');
    expect(assistant?.content.length).toBeGreaterThan(3_000);
    expect(assistant?.content.endsWith('…')).toBe(false);
  });

  it('keeps a long finished summary after resumes instead of collapsing to a file-count stub', () => {
    const summary = [
      'Phase 4 landed the suite ops helpers and the profile list command.',
      'I will keep the runner contract and the report paths stable.',
      'Let me confirm the doctor JSON, then I will list the tablet profile.',
      'I am going to re-run the focused checks that already passed.',
      'Let me record the finish summary for the campaign.',
      'I will leave leftover NavigationPage diagnostics untouched.',
      'Let me keep the saved plan path on the desk.',
      'I should report the files that changed in this campaign.',
      'Let me close with the verification matrix results.',
      'The campaign kept the runner contract, profile list, and report paths.',
      'Doctor JSON returned checks and the tablet profile listed as expected.',
      `${'Keep the finished campaign summary visible in history. '.repeat(8)}`.trim(),
    ].join('\n');
    expect(summary.length).toBeGreaterThan(800);
    expect(
      enrichAssistantCarryText({
        answer: summary,
        changedPaths: ['scripts/runProfile.ts', 'src/ops.ts', 'README.md'],
      }),
    ).toBe(summary);
    expect(
      enrichAssistantCarryText({
        answer: summary,
        changedPaths: ['scripts/runProfile.ts', 'src/ops.ts', 'README.md'],
      }),
    ).not.toMatch(/Completed workspace edits/);
  });

  it('unions file changes across approval resumes', () => {
    const merged = unionFileChanges(
      {
        runId: 'a1',
        files: [
          { path: 'scripts/runProfile.ts', status: 'M', additions: 2, deletions: 0 },
          { path: 'src/ops.ts', status: 'A', additions: 10, deletions: 0 },
        ],
        totalAdditions: 12,
        totalDeletions: 0,
      },
      {
        runId: 'a1',
        files: [
          { path: 'README.md', status: 'M', additions: 1, deletions: 0 },
        ],
        totalAdditions: 1,
        totalDeletions: 0,
      },
      'a1',
    );
    expect(merged?.files.map((file) => file.path)).toEqual([
      'scripts/runProfile.ts',
      'src/ops.ts',
      'README.md',
    ]);
    expect(merged?.totalCount).toBe(3);
  });
});
