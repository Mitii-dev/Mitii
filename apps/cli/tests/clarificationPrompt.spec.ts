import { describe, expect, it } from 'vitest';

import type { AgentRunResult } from '@mitii/sdk';

import {
  formatClarificationPrompt,
  resolveClarificationCliAnswer,
} from '../src/clarificationPrompt.js';

function suspension(): NonNullable<AgentRunResult['suspension']> {
  return {
    kind: 'clarification_required',
    rationale: 'Need a target',
    clarificationPrompt: 'What should I fix?',
    clarificationContext: ['The ask does not name a file.'],
    clarificationOptions: [
      { id: 'outcome:act', label: 'Make a targeted change' },
      {
        id: 'outcome:investigate',
        label: 'Investigate first',
        recommended: true,
        reason: 'No target is named.',
      },
    ],
  };
}

describe('CLI clarification card', () => {
  it('prints context, recommended first, and custom hint last', () => {
    const prompt = formatClarificationPrompt(suspension());
    expect(prompt).toContain('The ask does not name a file.');
    expect(prompt).toContain('What should I fix?');
    expect(prompt.indexOf('Investigate first')).toBeLessThan(
      prompt.indexOf('Make a targeted change'),
    );
    expect(prompt).toContain('(recommended)');
    expect(prompt).toContain('Enter a number, option label, or your own answer.');
  });

  it('maps a number to the recommended-first option id', () => {
    expect(resolveClarificationCliAnswer('1', suspension())).toBe(
      'outcome:investigate',
    );
    expect(resolveClarificationCliAnswer('custom path', suspension())).toBe(
      'custom path',
    );
  });
});
