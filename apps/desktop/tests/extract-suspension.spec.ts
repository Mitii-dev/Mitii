import { describe, expect, it } from 'vitest';

import { extractSuspension } from '../src/shared/suspension.js';

describe('extractSuspension', () => {
  it('passes clarifyOrigin for hollow_plan clarifications', () => {
    const suspension = extractSuspension({
      status: 'suspended',
      runId: 'run-1',
      suspension: {
        kind: 'clarification_required',
        rationale: 'Runtime shell suspended for host decision.',
        clarificationPrompt: 'Plan needed before building.',
        clarifyOrigin: 'hollow_plan',
      },
    });
    expect(suspension).toMatchObject({
      runId: 'run-1',
      kind: 'clarification_required',
      clarifyOrigin: 'hollow_plan',
      clarificationPrompt: 'Plan needed before building.',
    });
  });

  it('extracts clarification context and recommended options', () => {
    const suspension = extractSuspension({
      status: 'suspended',
      runId: 'run-clarify',
      suspension: {
        kind: 'clarification_required',
        rationale: 'Need a target',
        clarificationPrompt: 'What should I fix?',
        clarificationContext: ['The ask does not name a file.'],
        clarificationOptions: [
          {
            id: 'outcome:investigate',
            label: 'Investigate first',
            recommended: true,
            reason: 'No target is named.',
          },
          { id: 'outcome:act', label: 'Make a targeted change' },
        ],
      },
    });
    expect(suspension?.clarificationContext).toEqual([
      'The ask does not name a file.',
    ]);
    expect(suspension?.clarificationOptions?.[0]).toMatchObject({
      recommended: true,
      reason: 'No target is named.',
    });
  });

  it('extracts plan steps for plan_approval_required', () => {
    const suspension = extractSuspension({
      status: 'suspended',
      runId: 'run-2',
      suspension: {
        kind: 'plan_approval_required',
        rationale: 'Runtime shell suspended for plan approval.',
        plan: {
          objective: 'Ship the wedding site',
          phases: [
            {
              name: 'Setup',
              steps: [
                {
                  id: 's1',
                  intent: 'Scaffold pages',
                  actionSummary: 'Create routes',
                },
              ],
            },
          ],
        },
      },
    });
    expect(suspension?.plan).toMatchObject({
      objective: 'Ship the wedding site',
      phaseCount: 1,
      steps: [
        {
          id: 's1',
          title: 'Setup: Scaffold pages',
          detail: 'Create routes',
        },
      ],
    });
  });

  it('reads savedPlanPath from the result root for plan approval', () => {
    const suspension = extractSuspension({
      status: 'suspended',
      runId: 'run-3',
      savedPlanPath: '.mitii/plans/notes-plan.md',
      suspension: {
        kind: 'plan_approval_required',
        rationale: 'Runtime shell suspended for plan approval.',
        plan: {
          objective: 'Notes app',
          phases: [],
        },
      },
    });
    expect(suspension?.savedPlanPath).toBe('.mitii/plans/notes-plan.md');
  });
});
