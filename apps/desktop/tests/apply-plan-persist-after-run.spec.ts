import { describe, expect, it, vi } from 'vitest';

import { applyPlanPersistAfterRun } from '../src/renderer/chat/hooks/applyPlanPersistAfterRun.js';

function setters() {
  return {
    setPendingPlan: vi.fn(),
    setPendingPlanPath: vi.fn(),
    setPendingPlanStrategy: vi.fn(),
    setPendingTaskList: vi.fn(),
    setCompletedPlanStepIds: vi.fn(),
    setPendingNextActionPrompt: vi.fn(),
  };
}

describe('applyPlanPersistAfterRun', () => {
  it('clears plan progress after a finished agent campaign', () => {
    const ui = setters();
    const patch = applyPlanPersistAfterRun({
      runMode: 'agent',
      resultStatus: 'completed',
      approvedPlan: true,
      clearPendingPlanAfter: true,
      resultTaskList: {
        schemaVersion: 1,
        source: 'plan',
        items: [{ id: 't1', title: 'Write login', status: 'done' }],
      },
      resultPendingCount: 0,
      phaseStatus: 'done',
      finalAssistant: 'Campaign complete.',
      ...ui,
    });
    expect(patch?.clearPendingPlan).toBe(true);
    expect(ui.setPendingPlan).toHaveBeenCalledWith(null);
  });

  it('keeps the plan while campaign work is still open', () => {
    const ui = setters();
    const patch = applyPlanPersistAfterRun({
      runMode: 'agent',
      resultStatus: 'completed',
      approvedPlan: true,
      clearPendingPlanAfter: true,
      resultPlan: {
        schemaVersion: 1,
        objective: 'Fix login',
        assumptions: [],
        openQuestions: [],
        contextReviewed: [],
        constraints: [],
        dimensions: {
          scope: 'package',
          risk: 'low',
          clarity: 'clear',
          complexity: 'simple',
          changeImpact: [],
        },
        phases: [],
        risks: [],
        alternatives: [],
        verification: { checks: [], manualQa: [], commands: [] },
        approvalRequired: true,
        processHintsApplied: [],
      },
      resultTaskList: {
        schemaVersion: 1,
        source: 'plan',
        items: [{ id: 't1', title: 'Write login', status: 'active' }],
      },
      resultPendingCount: 1,
      phaseStatus: 'running',
      finalAssistant: 'Still open: Write login.',
      ...ui,
    });
    expect(patch?.clearPendingPlan).not.toBe(true);
    expect(ui.setPendingPlan).not.toHaveBeenCalledWith(null);
  });

  it('keeps pendingPlan visible on continue_required', () => {
    const ui = setters();
    const resultPlan = {
      schemaVersion: 1 as const,
      objective: 'Update README smoke notes',
      assumptions: [],
      openQuestions: [],
      contextReviewed: [],
      constraints: [],
      dimensions: {
        scope: 'package',
        risk: 'low' as const,
        clarity: 'clear' as const,
        complexity: 'simple' as const,
        changeImpact: [],
      },
      phases: [],
      risks: [],
      alternatives: [],
      verification: { checks: [], manualQa: [], commands: [] },
      approvalRequired: false,
      processHintsApplied: [],
    };
    const patch = applyPlanPersistAfterRun({
      runMode: 'agent',
      resultStatus: 'suspended',
      approvedPlan: false,
      suspensionKind: 'continue_required',
      resultPlan,
      finalAssistant: 'Verify is still open.',
      ...ui,
    });
    expect(patch?.pendingPlan).toEqual(resultPlan);
    expect(ui.setPendingPlan).toHaveBeenCalledWith(resultPlan);
  });
});
