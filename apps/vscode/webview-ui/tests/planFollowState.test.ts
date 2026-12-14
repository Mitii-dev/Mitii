import { describe, expect, it } from 'vitest';

import { phaseRowsFromPlan } from '../src/planFollowState';
import type { PlanView } from '../src/protocol';

function plan(phases: NonNullable<PlanView['phases']>): PlanView {
  return {
    title: 'Campaign',
    objective: 'Campaign',
    steps: [],
    phases,
  };
}

describe('phaseRowsFromPlan', () => {
  it('hides Discover after planning already discovered', () => {
    const rows = phaseRowsFromPlan(
      plan([
        {
          id: 'phase-discover',
          name: 'Discover',
          steps: [
            {
              id: 'd1',
              title: 'Discover: Locate current behavior',
              status: 'pending',
            },
          ],
        },
        {
          id: 'phase-change',
          name: 'Change',
          steps: [
            {
              id: 'c1',
              title: 'Change: Patch login',
              status: 'active',
            },
          ],
        },
      ]),
    );
    expect(rows.map((row) => row.title)).toEqual(['Change']);
  });

  it('keeps Discover when it is still execute work', () => {
    const rows = phaseRowsFromPlan(
      plan([
        {
          id: 'phase-discover',
          name: 'Discover',
          steps: [
            {
              id: 'd1',
              title: 'Discover: Inspect login callers',
              status: 'active',
              targetRefs: ['src/auth/Login.ts'],
            },
          ],
        },
        {
          id: 'phase-change',
          name: 'Change',
          steps: [
            {
              id: 'c1',
              title: 'Change: Patch login',
              status: 'pending',
            },
          ],
        },
      ]),
    );
    expect(rows.map((row) => [row.title, row.status])).toEqual([
      ['Discover', 'active'],
      ['Change', 'pending'],
    ]);
  });

  it('keeps a finished Discover phase visible as done', () => {
    const rows = phaseRowsFromPlan(
      plan([
        {
          id: 'phase-discover',
          name: 'Discover',
          steps: [
            {
              id: 'd1',
              title: 'Discover: Inspect login callers',
              status: 'done',
            },
          ],
        },
        {
          id: 'phase-change',
          name: 'Change',
          steps: [
            {
              id: 'c1',
              title: 'Change: Patch login',
              status: 'paused',
            },
          ],
        },
      ]),
    );
    expect(rows.map((row) => [row.title, row.status])).toEqual([
      ['Discover', 'done'],
      ['Change', 'paused'],
    ]);
  });

  it('uses host phase status instead of step status', () => {
    const rows = phaseRowsFromPlan(
      plan([
        {
          id: 'phase-change',
          name: 'Change',
          status: 'paused',
          steps: [
            {
              id: 'c1',
              title: 'Change: Patch login',
              status: 'done',
            },
          ],
        },
        {
          id: 'phase-verify',
          name: 'Verify',
          status: 'pending',
          steps: [
            {
              id: 'v1',
              title: 'Verify: Run tests',
              status: 'pending',
            },
          ],
        },
      ]),
    );
    expect(rows.map((row) => [row.title, row.status])).toEqual([
      ['Change', 'paused'],
      ['Verify', 'pending'],
    ]);
  });
});
