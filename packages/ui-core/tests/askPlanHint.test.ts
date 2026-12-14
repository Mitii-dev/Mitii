import { describe, expect, it } from 'vitest';

import {
  buildSwitchToPlanPrompt,
  shouldOfferAskPlanHint,
} from '../src/askPlanHint.js';

describe('shouldOfferAskPlanHint', () => {
  it('is false outside ask mode', () => {
    expect(
      shouldOfferAskPlanHint({
        mode: 'agent',
        prompt: 'Migrate the whole architecture across the repository',
      }),
    ).toBe(false);
  });

  it('offers on architecture / migration language', () => {
    expect(
      shouldOfferAskPlanHint({
        mode: 'ask',
        prompt:
          'Migrate mitii-bench case layout across the repository with phased rollout',
      }),
    ).toBe(true);
  });

  it('offers when planningDepth is visible', () => {
    expect(
      shouldOfferAskPlanHint({
        mode: 'ask',
        prompt: 'short',
        planningDepth: 'visible',
      }),
    ).toBe(true);
  });

  it('skips tiny asks', () => {
    expect(
      shouldOfferAskPlanHint({
        mode: 'ask',
        prompt: 'What is a promise?',
      }),
    ).toBe(false);
  });
});

describe('buildSwitchToPlanPrompt', () => {
  it('keeps the original ask under a plan lead', () => {
    const prompt = buildSwitchToPlanPrompt('Migrate catalog paths');
    expect(prompt).toContain('Migrate catalog paths');
    expect(prompt).toContain('enterprise plan');
  });
});
