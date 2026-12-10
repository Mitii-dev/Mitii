import { describe, expect, it } from 'vitest';

import { buildChallengePlanPrompt } from '../src/challengePlanPrompt.js';

describe('buildChallengePlanPrompt (G3/D23)', () => {
  it('includes staff-review axes and stays in plan', () => {
    const prompt = buildChallengePlanPrompt('Migrate mitii-bench');
    expect(prompt).toContain('Migrate mitii-bench');
    expect(prompt).toContain('riskiest step');
    expect(prompt).toContain('alternatives');
    expect(prompt).toContain('Stay in Plan mode');
    expect(prompt).not.toMatch(/implement the approved plan/i);
  });

  it('works without an objective', () => {
    const prompt = buildChallengePlanPrompt();
    expect(prompt).toContain('Challenge the current plan');
    expect(prompt).not.toContain('Focus on this plan objective');
  });
});
