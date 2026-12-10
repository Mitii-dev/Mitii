import { describe, expect, it } from 'vitest';

import { buildReviewPlanInNewChatPrompt } from '../src/reviewPlanInNewChatPrompt.js';

describe('buildReviewPlanInNewChatPrompt', () => {
  it('asks for a fresh Ask-mode review without implementing', () => {
    const prompt = buildReviewPlanInNewChatPrompt({
      objective: 'Ship auth refresh',
      savedPlanPath: '.mitii/plans/auth.md',
    });
    expect(prompt).toContain('Ship auth refresh');
    expect(prompt).toContain('`.mitii/plans/auth.md`');
    expect(prompt).toContain('second reviewer');
    expect(prompt).toMatch(/do not implement/i);
    expect(prompt).toContain('Stay in Ask mode');
    expect(prompt).toContain('go / no-go');
  });

  it('falls back to .mitii/plans when no saved path', () => {
    const prompt = buildReviewPlanInNewChatPrompt();
    expect(prompt).toContain('`.mitii/plans/`');
  });
});
