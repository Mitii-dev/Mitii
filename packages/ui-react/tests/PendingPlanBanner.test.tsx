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

  it('shows the default description and runs the Build action', () => {
    const onExecute = vi.fn();
    render(<PendingPlanBanner visible onExecuteInAgent={onExecute} />);
    expect(screen.getByRole('status').textContent).toContain('Plan ready.');
    expect(screen.getByRole('status').textContent).toContain(
      'Type changes in chat',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Agent' }));
    expect(onExecute).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('supports a custom description and dismiss', () => {
    const onDismiss = vi.fn();
    render(
      <PendingPlanBanner
        visible
        description="Build to implement it."
        onExecuteInAgent={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      'Build to implement it.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('disables actions while busy', () => {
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
      (
        screen.getByRole('button', {
          name: 'Switch to Agent',
        }) as HTMLButtonElement
      )
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Challenge plan' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Dismiss' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('runs Challenge plan when provided', () => {
    const onChallenge = vi.fn();
    render(
      <PendingPlanBanner
        visible
        onExecuteInAgent={vi.fn()}
        onChallenge={onChallenge}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Challenge plan' }));
    expect(onChallenge).toHaveBeenCalledTimes(1);
  });

  it('runs Review in new chat when provided', () => {
    const onReviewInNewChat = vi.fn();
    render(
      <PendingPlanBanner
        visible
        onExecuteInAgent={vi.fn()}
        onReviewInNewChat={onReviewInNewChat}
      />,
    );
    fireEvent.click(
      screen.getByRole('button', { name: 'Review in new chat' }),
    );
    expect(onReviewInNewChat).toHaveBeenCalledTimes(1);
  });

  it('runs Check vs plan when provided', () => {
    const onAuditVsPlan = vi.fn();
    render(
      <PendingPlanBanner
        visible
        onExecuteInAgent={vi.fn()}
        onAuditVsPlan={onAuditVsPlan}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Check vs plan' }));
    expect(onAuditVsPlan).toHaveBeenCalledTimes(1);
  });

  it('runs Research more when provided', () => {
    const onResearchMore = vi.fn();
    render(
      <PendingPlanBanner
        visible
        onExecuteInAgent={vi.fn()}
        onResearchMore={onResearchMore}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Research more' }));
    expect(onResearchMore).toHaveBeenCalledTimes(1);
  });

  it('supports Switch to Agent primary label and keep-adding copy', () => {
    render(
      <PendingPlanBanner
        visible
        primaryLabel="Switch to Agent"
        description="You can keep adding or improving in chat, then switch to Agent to build."
        onExecuteInAgent={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Switch to Agent' }),
    ).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(
      'keep adding or improving',
    );
  });
});
