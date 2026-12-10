import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AskPlanHintBanner } from '../src/AskPlanHintBanner.js';

afterEach(() => cleanup());

describe('AskPlanHintBanner', () => {
  it('renders nothing when not visible', () => {
    const { container } = render(
      <AskPlanHintBanner visible={false} onSwitchToPlan={vi.fn()} />,
    );
    expect(container.innerHTML).toBe('');
  });

  it('runs Switch to Plan', () => {
    const onSwitch = vi.fn();
    render(
      <AskPlanHintBanner
        visible
        onSwitchToPlan={onSwitch}
        onDismiss={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Switch to Plan' }));
    expect(onSwitch).toHaveBeenCalledTimes(1);
  });
});
