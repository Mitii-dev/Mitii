import { describe, expect, it } from 'vitest';

import {
  buildResearchMorePrompt,
  planReadinessGaps,
  shouldOfferResearchMore,
} from '../src/researchMorePrompt.js';

describe('researchMorePrompt (host Research more)', () => {
  it('offers only when readiness has gaps and is not ready', () => {
    expect(
      shouldOfferResearchMore({
        discoveryReadiness: {
          status: 'capped_incomplete',
          gaps: ['Need auth entrypoints'],
        },
      }),
    ).toBe(true);
    expect(
      shouldOfferResearchMore({
        discoveryReadiness: {
          status: 'ready',
          gaps: ['leftover note'],
        },
      }),
    ).toBe(false);
    expect(shouldOfferResearchMore({ discoveryReadiness: { status: 'stagnated', gaps: [] } })).toBe(
      false,
    );
  });

  it('builds prompt from gaps and stays in plan', () => {
    const prompt = buildResearchMorePrompt({
      objective: 'Migrate mitii-bench',
      gaps: ['Need package entrypoints', 'Verify command unclear'],
    });
    expect(prompt).toContain('Migrate mitii-bench');
    expect(prompt).toContain('Need package entrypoints');
    expect(prompt).toContain('Stay in Plan mode');
    expect(prompt).not.toMatch(/implement the approved plan/i);
  });

  it('extracts trimmed gaps', () => {
    expect(
      planReadinessGaps({
        discoveryReadiness: { gaps: ['  a  ', '', 'b'] },
      }),
    ).toEqual(['a', 'b']);
  });
});
