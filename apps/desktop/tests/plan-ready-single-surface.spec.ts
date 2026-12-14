import { describe, expect, it } from 'vitest';

import { deriveViewState } from '../src/renderer/app/deriveViewState.js';

const pendingPlan = {
  schemaVersion: 1,
  objective: 'Migrate case layout',
  assumptions: [],
  openQuestions: [],
  contextReviewed: [],
  constraints: [],
  dimensions: {
    scope: 'repository',
    risk: 'medium' as const,
    clarity: 'clear',
    complexity: 'complex',
    changeImpact: ['code' as const],
  },
  phases: [
    {
      id: 'phase-1',
      name: 'Freeze inventory',
      purpose: 'Baseline',
      steps: [
        {
          id: 'step-1',
          intent: 'Freeze catalog',
          targetRefs: ['packages/runner/src/catalog.js'],
          actionSummary: 'Write baseline',
          expectedOutcome: 'Frozen',
          riskLevel: 'low' as const,
        },
      ],
      dependencies: [],
      successCriteria: [],
    },
    {
      id: 'phase-verify',
      name: 'Verify',
      purpose: 'Prove it',
      steps: [
        {
          id: 'step-v1',
          intent: 'Phase 1 verification — baseline',
          targetRefs: ['package.json'],
          actionSummary: 'Run vitest',
          expectedOutcome: 'Green',
          riskLevel: 'low' as const,
        },
      ],
      dependencies: ['phase-1'],
      successCriteria: [],
    },
  ],
  risks: [],
  alternatives: [],
  verification: { checks: [], manualQa: [], commands: [] },
  approvalRequired: true,
  processHintsApplied: [],
};

function baseDeps(overrides: Record<string, unknown> = {}) {
  return {
    history: [],
    pendingPlan,
    pendingPlanPath:
      '.mitii/plans/12-09-2026-04-37-f39553-migrate-mitii-bench.md',
    busy: false,
    pendingTaskList: null,
    completedPlanStepIds: new Set<string>(),
    messages: [],
    reviewDismissed: false,
    reviewFindings: [],
    pendingNextActionPrompt: null,
    pendingConverge: null,
    pendingAskPlanHint: null,
    suspension: null,
    view: 'chat' as const,
    chatLayout: 'chat' as const,
    workspaceSide: 'explorer' as const,
    mode: 'plan' as const,
    dbAccess: 'readonly' as const,
    settings: { ui: { features: {} }, onboarding: { completed: true } },
    ...overrides,
  };
}

describe('plan-ready single surface (Cursor-like)', () => {
  it('hides follow strip while ApprovalCard owns plan_approval_required', () => {
    const state = deriveViewState(
      baseDeps({
        suspension: {
          kind: 'plan_approval_required',
          plan: {
            objective: pendingPlan.objective,
            steps: [
              { id: 's1', title: 'Freeze', detail: 'catalog' },
              { id: 's2', title: 'Verify', detail: 'vitest' },
            ],
          },
          savedPlanPath: pendingPlanPath(),
        },
      }) as never,
    );

    expect(state.planFollowView).toBeNull();
    expect(state.showPendingPlanBuild).toBe(false);
  });

  it('hides follow strip when idle Build bar owns the pending plan', () => {
    const state = deriveViewState(baseDeps() as never);
    expect(state.showPendingPlanBuild).toBe(true);
    expect(state.planFollowView).toBeNull();
  });

  it('shows follow strip once Build/run is busy', () => {
    const state = deriveViewState(
      baseDeps({
        busy: true,
        suspension: null,
      }) as never,
    );
    expect(state.showPendingPlanBuild).toBe(false);
    expect(state.planFollowView).not.toBeNull();
    expect(state.planFollowView?.steps?.length).toBeGreaterThan(0);
  });
});

function pendingPlanPath(): string {
  return '.mitii/plans/12-09-2026-04-37-f39553-migrate-mitii-bench.md';
}
