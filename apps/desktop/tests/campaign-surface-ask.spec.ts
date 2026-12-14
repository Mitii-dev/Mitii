import { describe, expect, it } from 'vitest';

import { resolveCampaignSurface } from '../src/shared/hostOffer.js';

describe('resolveCampaignSurface ask gate (desktop)', () => {
  it('never shows Continue for ask with a sticky open desk', () => {
    const surface = resolveCampaignSurface({
      mode: 'ask',
      taskList: {
        schemaVersion: 1,
        source: 'plan',
        purpose: 'execution',
        items: [
          { id: 's1', title: 'Desk title', status: 'pending' },
        ],
      },
      nextAction: {
        kind: 'continue_checklist',
        prompt: 'Continue with the next plan item: Desk title',
      },
      hasPendingPlan: true,
    });
    expect(surface.offer.kind).toBe('none');
    expect(surface.showPlanStripContinue).toBe(false);
    expect(surface.showContinueBar).toBe(false);
    expect(surface.showBuild).toBe(false);
    expect(surface.allowCarryDesk).toBe(false);
  });
});
