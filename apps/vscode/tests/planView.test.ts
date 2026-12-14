import { describe, expect, it } from 'vitest';
import { PLANNING_SCHEMA_VERSION } from '@mitii/sdk';

import { planViewFromArtifact } from '../src/planView.ts';

function samplePlan() {
  return {
    schemaVersion: PLANNING_SCHEMA_VERSION,
    objective: 'Add SSO without breaking password login',
    assumptions: ['Password login remains'],
    openQuestions: ['Which OIDC provider?'],
    contextReviewed: [],
    constraints: ['Keep password login working'],
    dimensions: {
      scope: 'package',
      risk: 'high' as const,
      clarity: 'partially_clear',
      complexity: 'complex',
      changeImpact: ['code' as const, 'security' as const],
    },
    phases: [
      {
        id: 'phase-1',
        name: 'Discover',
        purpose: 'Map auth seams',
        steps: [
          {
            id: 'step-1',
            intent: 'Locate auth flow',
            targetRefs: ['src/auth'],
            actionSummary: 'Search and read auth module',
            expectedOutcome: 'Targets known',
            riskLevel: 'medium' as const,
            verification: 'List auth entrypoints',
          },
        ],
        dependencies: [],
        successCriteria: ['Targets identified'],
      },
    ],
    risks: [
      {
        id: 'risk-1',
        summary: 'Session regression',
        severity: 'high' as const,
        mitigation: 'Keep session store unchanged',
      },
    ],
    alternatives: [],
    verification: {
      checks: ['unit tests'],
      manualQa: ['Login smoke'],
      commands: ['pnpm test'],
    },
    rollback: 'Revert auth changes',
    approvalRequired: true,
    processHintsApplied: [],
  };
}

describe('planViewFromArtifact', () => {
  it('maps PlanArtifact into an enriched PlanView', () => {
    const view = planViewFromArtifact(
      {
        ...samplePlan(),
        discoveryReadiness: {
          status: 'capped_incomplete',
          progressPct: 42,
          gaps: ['Need auth entrypoints'],
        },
      },
      {
        savedPlanPath: '.mitii/plans/example.md',
      },
    );

    expect(view).not.toBeNull();
    expect(view!.title).toContain('Add SSO');
    expect(view!.objective).toBe('Add SSO without breaking password login');
    expect(view!.dimensions).toEqual({
      scope: 'package',
      risk: 'high',
      clarity: 'partially_clear',
      complexity: 'complex',
    });
    expect(view!.phases).toHaveLength(1);
    expect(view!.phases![0]!.name).toBe('Discover');
    expect(view!.steps[0]!.title).toContain('Locate auth flow');
    expect(view!.steps[0]!.targetRefs).toEqual(['src/auth']);
    expect(view!.risks?.[0]?.summary).toBe('Session regression');
    expect(view!.openQuestions).toContain('Which OIDC provider?');
    expect(view!.verificationSummary).toContain('unit tests');
    expect(view!.savedPlanPath).toBe('.mitii/plans/example.md');
    expect(view!.discoveryReadiness).toEqual({
      status: 'capped_incomplete',
      progressPct: 42,
      gaps: ['Need auth entrypoints'],
    });
  });

  it('returns null for missing plans', () => {
    expect(planViewFromArtifact(undefined)).toBeNull();
    expect(planViewFromArtifact(null)).toBeNull();
  });

  it('applies host phase progress including pause', () => {
    const view = planViewFromArtifact(samplePlan(), {
      progress: {
        activePhaseId: 'phase-1',
        completedPhaseIds: [],
        phaseStatus: 'paused',
        phases: [{ id: 'phase-1', status: 'paused' }],
      },
    });
    expect(view!.phases![0]!.steps[0]!.status).toBe('paused');
    expect(view!.phases![0]!.status).toBe('paused');
  });

  it('marks a completed phase done while the next phase is active', () => {
    const plan = samplePlan();
    plan.phases.push({
      id: 'phase-2',
      name: 'Change',
      purpose: 'Patch auth',
      steps: [
        {
          id: 'step-2',
          intent: 'Patch login',
          targetRefs: ['src/auth/Login.ts'],
          actionSummary: 'Keep password login',
          expectedOutcome: 'Login still works',
          riskLevel: 'medium',
          verification: 'Run auth tests',
        },
      ],
      dependencies: [],
      successCriteria: ['Password login remains'],
    });
    const view = planViewFromArtifact(plan, {
      progress: {
        activePhaseId: 'phase-2',
        completedPhaseIds: ['phase-1'],
        phaseStatus: 'running',
        phases: [
          { id: 'phase-1', status: 'done' },
          { id: 'phase-2', status: 'active' },
        ],
      },
    });
    expect(view!.phases![0]!.steps[0]!.status).toBe('done');
    expect(view!.phases![1]!.steps[0]!.status).toBe('active');
  });

  it('can mark live and completed plan steps for the UI', () => {
    const live = planViewFromArtifact(samplePlan(), {
      stepStatus: 'activeFirst',
    });
    const done = planViewFromArtifact(samplePlan(), {
      stepStatus: 'done',
    });

    expect(live!.steps[0]!.status).toBe('active');
    expect(done!.steps[0]!.status).toBe('done');
  });
});
