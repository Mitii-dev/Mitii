import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApprovalCards } from '../src/components/ApprovalCards';

afterEach(() => cleanup());

describe('plan ready banner', () => {
  it('shows the compact Plan ready bar with Open and Build', () => {
    const onApprove = vi.fn();
    const onOpenPlanFile = vi.fn();
    render(
      <ApprovalCards
        suspension={{
          runId: 'run-plan',
          kind: 'plan_approval_required',
          plan: {
            title: 'Login plan',
            steps: [],
            savedPlanPath: '.mitii/plans/login-plan.md',
            phases: [
              {
                id: 'phase-change',
                name: 'Change',
                steps: [{ id: 's1', title: 'Change: Patch login', status: 'pending' }],
              },
              {
                id: 'phase-verify',
                name: 'Verify',
                steps: [{ id: 's2', title: 'Verify: Run checks', status: 'pending' }],
              },
            ],
          },
        }}
        clarifyText=""
        onClarifyChange={vi.fn()}
        onSubmitClarify={vi.fn()}
        onStop={vi.fn()}
        onApprove={onApprove}
        onDeny={vi.fn()}
        onShowInlineDiff={vi.fn()}
        onOpenPlanFile={onOpenPlanFile}
      />,
    );
    expect(screen.getByText('Plan ready')).toBeTruthy();
    expect(screen.getByText(/2 phases/)).toBeTruthy();
    expect(screen.queryByText('Patch login')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open plan' }));
    expect(onOpenPlanFile).toHaveBeenCalledWith('.mitii/plans/login-plan.md');
    fireEvent.click(screen.getByRole('button', { name: 'Build' }));
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('button', { name: 'Build' })).toHaveLength(1);
  });
});
