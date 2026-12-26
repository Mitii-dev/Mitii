import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApprovalCards } from '../src/components/ApprovalCards';

afterEach(() => cleanup());

describe('hollow plan approval', () => {
  it('does not offer Build for a hollow plan', () => {
    render(
      <ApprovalCards
        suspension={{
          runId: 'run-hollow',
          kind: 'clarification_required',
          clarifyOrigin: 'hollow_plan',
          clarificationPrompt: 'Plan needed before building.',
        }}
        clarifyText=""
        onClarifyChange={vi.fn()}
        onSubmitClarify={vi.fn()}
        onStop={vi.fn()}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onShowInlineDiff={vi.fn()}
      />,
    );
    expect(screen.getByText('Plan needs repair')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Build' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Submit' })).toBeTruthy();
  });

  it('shows context, recommended option first, and custom input last', () => {
    render(
      <ApprovalCards
        suspension={{
          runId: 'run-card',
          kind: 'clarification_required',
          clarificationPrompt: 'What should I fix?',
          clarificationContext: ['The ask does not name a file.'],
          clarificationOptions: [
            { id: 'outcome:act', label: 'Make a targeted change' },
            {
              id: 'outcome:investigate',
              label: 'Investigate first',
              recommended: true,
              reason: 'No target is named.',
            },
          ],
        }}
        clarifyText=""
        onClarifyChange={vi.fn()}
        onSubmitClarify={vi.fn()}
        onStop={vi.fn()}
        onApprove={vi.fn()}
        onDeny={vi.fn()}
        onShowInlineDiff={vi.fn()}
      />,
    );
    expect(screen.getByText('The ask does not name a file.')).toBeTruthy();
    expect(screen.getByText('What should I fix?')).toBeTruthy();
    const buttons = screen.getAllByRole('button');
    const investigate = buttons.findIndex((button) =>
      button.textContent?.includes('Investigate first'),
    );
    const act = buttons.findIndex((button) =>
      button.textContent?.includes('Make a targeted change'),
    );
    expect(investigate).toBeGreaterThanOrEqual(0);
    expect(investigate).toBeLessThan(act);
    expect(screen.getByPlaceholderText('Or type your own answer…')).toBeTruthy();
  });
});
