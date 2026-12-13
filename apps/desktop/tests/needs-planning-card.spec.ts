import { describe, expect, it } from 'vitest';

import { agentRunNeedsPlanning } from '../src/renderer/chat/NeedsPlanningCard.js';

describe('agentRunNeedsPlanning', () => {
  it('shows the planning card while Agent mode is on the plan route', () => {
    expect(
      agentRunNeedsPlanning({
        mode: 'agent',
        busy: true,
        messages: [
          {
            role: 'assistant',
            activity: [{ title: 'Route · plan' }],
          },
        ],
      }),
    ).toBe(true);
  });

  it('stays hidden for a direct Agent execute route', () => {
    expect(
      agentRunNeedsPlanning({
        mode: 'agent',
        busy: true,
        messages: [
          {
            role: 'assistant',
            activity: [{ title: 'Route · execute' }],
          },
        ],
      }),
    ).toBe(false);
  });
});
