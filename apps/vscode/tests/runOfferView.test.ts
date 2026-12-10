import { describe, expect, it } from 'vitest';
import { resolveCampaignSurface } from '@mitii/sdk';

import { runOfferForWebview } from '../src/sidebar/runOfferView.js';

describe('runOfferForWebview', () => {
  it('maps verify_repair surface to webview offer', () => {
    const surface = resolveCampaignSurface({
      mode: 'agent',
      nextAction: {
        kind: 'verify_repair',
        prompt: 'Fix verification for api.test.ts',
      },
      taskList: {
        schemaVersion: 1,
        purpose: 'execution',
        source: 'agent',
        title: 'Verification repair',
        items: [
          {
            id: 't1',
            title: 'Verification failed · api.test.ts',
            status: 'pending',
            detail: '2 failed',
          },
        ],
      },
    });
    expect(runOfferForWebview(surface)).toEqual({
      kind: 'verify_repair',
      label: 'Verification failed · api.test.ts',
      prompt: 'Fix verification for api.test.ts',
      detail: '2 failed',
    });
  });

  it('returns null when verify repair is not shown', () => {
    const surface = resolveCampaignSurface({
      mode: 'ask',
      nextAction: {
        kind: 'verify_repair',
        prompt: 'Fix verification',
      },
    });
    expect(surface.showVerifyRepair).toBe(false);
    expect(runOfferForWebview(surface)).toBeNull();
  });
});
