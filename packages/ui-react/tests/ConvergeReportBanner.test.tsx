import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ConvergeReportBanner } from '../src/ConvergeReportBanner.js';
import type { ConvergeOfferView } from '@mitii/ui-core';

afterEach(() => cleanup());

const gapsOffer: ConvergeOfferView = {
  status: 'gaps',
  summaryMarkdown: '1 untouched target.',
  gapCount: 1,
  scopeCreepPaths: [],
  untouchedPlanTargets: ['a.ts'],
  openQuestions: [],
  gapTasks: [{ title: 'Touch a.ts' }],
};

describe('ConvergeReportBanner', () => {
  it('renders nothing without an offer', () => {
    const { container } = render(<ConvergeReportBanner offer={null} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows converged without continue CTA', () => {
    render(
      <ConvergeReportBanner
        offer={{ ...gapsOffer, status: 'converged', gapCount: 0 }}
        onContinueFromGaps={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Converged.');
    expect(
      screen.queryByRole('button', { name: 'Continue from gaps' }),
    ).toBeNull();
  });

  it('runs continue and dismiss for gaps', () => {
    const onContinue = vi.fn();
    const onDismiss = vi.fn();
    render(
      <ConvergeReportBanner
        offer={gapsOffer}
        onContinueFromGaps={onContinue}
        onDismiss={onDismiss}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain('Gaps vs plan.');
    fireEvent.click(screen.getByRole('button', { name: 'Continue from gaps' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('runs adversarial review when provided', () => {
    const onReview = vi.fn();
    render(
      <ConvergeReportBanner
        offer={{ ...gapsOffer, status: 'converged', gapCount: 0 }}
        onAdversarialReview={onReview}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Adversarial review' }));
    expect(onReview).toHaveBeenCalledTimes(1);
  });
});
