import { describe, expect, it } from 'vitest';

import { resolveCampaignSurface } from '../src/shared/hostOffer.js';
import { resolvePlanHandoff } from '../src/shared/planFormat.js';
import { planArtifactToFollowView } from '../src/renderer/chat/planFollowView.js';

const pendingPlan = {
  schemaVersion: 1,
  objective: 'Add notes create/list/edit',
  assumptions: [],
  openQuestions: [],
  contextReviewed: [],
  constraints: [],
  dimensions: {
    scope: 'package',
    risk: 'medium' as const,
    clarity: 'clear',
    complexity: 'moderate',
    changeImpact: ['code' as const],
  },
  phases: [
    {
      id: 'phase-change',
      name: 'Change',
      purpose: 'Implement notes',
      steps: [
        {
          id: 'step-1',
          intent: 'Add notes create',
          targetRefs: ['notes/create.ts'],
          actionSummary: 'Create endpoint',
          expectedOutcome: 'Notes create works',
          riskLevel: 'low' as const,
        },
      ],
      dependencies: [],
      successCriteria: [],
    },
  ],
  risks: [],
  alternatives: [],
  verification: { checks: [], manualQa: [], commands: [] },
  approvalRequired: false,
  processHintsApplied: [],
};

describe('plan mode Build surface (desktop)', () => {
  it('hides Build while busy and shows it when a pending plan is ready', () => {
    expect(
      resolveCampaignSurface({
        mode: 'plan',
        hasPendingPlan: true,
        busy: true,
      }).showBuild,
    ).toBe(false);

    expect(
      resolveCampaignSurface({
        mode: 'plan',
        hasPendingPlan: true,
        busy: false,
      }).showBuild,
    ).toBe(true);
  });

  it('does not stack a Plan-ready follow strip on idle Build / approval', () => {
    expect(
      resolveCampaignSurface({
        mode: 'plan',
        hasPendingPlan: true,
        busy: false,
        executionStarted: false,
      }).showPlanFollowReadonly,
    ).toBe(false);

    expect(
      resolveCampaignSurface({
        mode: 'plan',
        hasPendingPlan: true,
        suspensionKind: 'plan_approval_required',
      }).showPlanFollowReadonly,
    ).toBe(false);

    expect(
      resolveCampaignSurface({
        mode: 'plan',
        hasPendingPlan: true,
        busy: true,
      }).showPlanFollowReadonly,
    ).toBe(true);
  });

  it('hides Build during clarification_required even with a leftover pending plan', () => {
    expect(
      resolveCampaignSurface({
        mode: 'plan',
        hasPendingPlan: true,
        suspensionKind: 'clarification_required',
      }).showBuild,
    ).toBe(false);
  });

  it('carries prior pendingPlan on plan-mode follow-up submit', () => {
    const carried = resolvePlanHandoff({
      mode: 'plan',
      pendingPlan,
    });
    expect(carried?.objective).toBe('Add notes create/list/edit');
    expect(carried?.phases[0]?.steps[0]?.intent).toContain('notes create');
  });

  it('does not hand a pending plan to a new unrelated agent ask', () => {
    expect(
      resolvePlanHandoff({
        mode: 'agent',
        pendingPlan,
        message: 'add a new test case in frontend unique',
      }),
    ).toBeUndefined();
    expect(
      resolvePlanHandoff({
        mode: 'agent',
        pendingPlan,
        message: 'Implement the approved plan.',
      })?.objective,
    ).toBe('Add notes create/list/edit');
  });

  it('surfaces savedPlanPath on the follow view after finalize', () => {
    const view = planArtifactToFollowView(
      pendingPlan,
      false,
      null,
      undefined,
      '.mitii/plans/notes-plan.md',
    );
    expect(view?.savedPlanPath).toBe('.mitii/plans/notes-plan.md');
    expect(view?.objective).toContain('notes');
  });
});
