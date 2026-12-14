import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PendingPlanBanner } from '../src/index.js';

afterEach(() => cleanup());

describe('PendingPlanBanner', () => {
  it('renders nothing when not visible', () => {
    const { container } = render(
      <PendingPlanBanner visible={false} onExecuteInAgent={vi.fn()} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('shows the compact Plan ready bar and runs Build', () => {
    const onExecute = vi.fn();
    render(
      <PendingPlanBanner
        visible
        phaseCount={3}
        onExecuteInAgent={onExecute}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Plan ready');
    expect(screen.getByRole('status').textContent).toContain('3 phases');
    fireEvent.click(screen.getByRole('button', { name: 'Build' }));
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Challenge plan' })).toBeNull();
  });

  it('opens the plan file when Open is available', () => {
    const onOpenPlan = vi.fn();
    render(
      <PendingPlanBanner
        visible
        phaseCount={2}
        onExecuteInAgent={vi.fn()}
        onOpenPlan={onOpenPlan}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open plan' }));
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
  });

  it('disables Build while busy', () => {
    render(
      <PendingPlanBanner
        visible
        busy
        onExecuteInAgent={vi.fn()}
        onChallenge={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(
      (screen.getByRole('button', { name: 'Build' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});
