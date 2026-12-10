import { describe, expect, it } from 'vitest';

import {
  buildAuditDiffAgainstPlanPrompt,
  collectPlanWriteTargets,
} from '../src/auditDiffAgainstPlanPrompt.js';

describe('buildAuditDiffAgainstPlanPrompt', () => {
  it('includes deterministic pre-check and Ask-mode audit instructions', () => {
    const prompt = buildAuditDiffAgainstPlanPrompt({
      objective: 'Ship auth',
      savedPlanPath: '.mitii/plans/auth.md',
      planTargets: ['src/auth'],
      changedPaths: ['src/auth/Login.ts', 'src/extra.ts'],
    });
    expect(prompt).toContain('Ship auth');
    expect(prompt).toContain('`.mitii/plans/auth.md`');
    expect(prompt).toContain('Scope creep');
    expect(prompt).toContain('src/extra.ts');
    expect(prompt).toContain('Stay in Ask mode');
  });
});

describe('collectPlanWriteTargets', () => {
  it('flattens phase and flat step targetRefs', () => {
    expect(
      collectPlanWriteTargets({
        phases: [
          { steps: [{ targetRefs: ['a.ts'] }, { targetRefs: ['b.ts'] }] },
        ],
        steps: [{ targetRefs: ['a.ts', 'c.ts'] }],
      }),
    ).toEqual(['a.ts', 'b.ts', 'c.ts']);
  });
});
