import { describe, expect, it } from 'vitest';

import { classifyPathsAgainstPlanTargets } from '../src/auditPathsAgainstPlan.js';

describe('classifyPathsAgainstPlanTargets', () => {
  it('splits planned touch, scope creep, and untouched targets', () => {
    const audit = classifyPathsAgainstPlanTargets({
      planTargets: ['src/auth', 'src/api/client.ts'],
      changedPaths: [
        'src/auth/Login.ts',
        'src/unrelated/Extra.ts',
        'src/api/client.ts',
      ],
    });
    expect(audit.plannedTouched).toEqual([
      'src/auth/Login.ts',
      'src/api/client.ts',
    ]);
    expect(audit.scopeCreep).toEqual(['src/unrelated/Extra.ts']);
    expect(audit.untouchedTargets).toEqual([]);
  });

  it('reports untouched plan targets', () => {
    const audit = classifyPathsAgainstPlanTargets({
      planTargets: ['src/a.ts', 'src/b.ts'],
      changedPaths: ['src/a.ts'],
    });
    expect(audit.untouchedTargets).toEqual(['src/b.ts']);
  });
});
