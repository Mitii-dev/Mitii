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
});
