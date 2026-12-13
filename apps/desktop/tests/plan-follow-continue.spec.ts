import { describe, expect, it } from 'vitest';

import {
  planFollowNeedsContinue,
  currentPlanStep,
  stepSelectable,
} from '../src/renderer/chat/PlanFollowStrip.js';

describe('planFollowNeedsContinue', () => {
  const plan = {
    objective: 'HTTP + React',
    steps: [
      { id: '1', title: 'HTTP desugar', status: 'done' as const },
      { id: '2', title: 'Add React cases', status: 'pending' as const },
    ],
  };

  it('stays hidden for leftover open steps', () => {
    expect(planFollowNeedsContinue(plan, false)).toBe(false);
    expect(currentPlanStep(plan)?.step.title).toBe('Add React cases');
  });

  it('is true when the current phase is paused', () => {
    expect(
      planFollowNeedsContinue(
        {
          steps: [
            { id: '1', title: 'Change', status: 'paused' },
            { id: '2', title: 'Verify', status: 'pending' },
          ],
        },
        false,
      ),
    ).toBe(true);
  });

  it('is false while running', () => {
    expect(planFollowNeedsContinue(plan, true)).toBe(false);
  });

  it('is false when all done', () => {
    expect(
      planFollowNeedsContinue(
        {
          steps: [
            { id: '1', title: 'A', status: 'done' },
            { id: '2', title: 'B', status: 'done' },
          ],
        },
        false,
      ),
    ).toBe(false);
  });
});

describe('stepSelectable (multi-agent split)', () => {
  it('allows pending/active and blocks done/skipped', () => {
    expect(stepSelectable('pending')).toBe(true);
    expect(stepSelectable('active')).toBe(true);
    expect(stepSelectable('done')).toBe(false);
    expect(stepSelectable('skipped')).toBe(false);
  });
});
