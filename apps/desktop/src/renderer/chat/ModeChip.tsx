/** Small mode badge (icon + label) shown beside the assistant role label. */

import type { ReactNode } from 'react';
import {
  IconModeAgent,
  IconModeAsk,
  IconModePlan,
} from '../shell/ActivityIcons.js';

const MODE_META: Readonly<Record<string, { label: string; icon: ReactNode }>> = {
  agent: { label: 'Agent', icon: <IconModeAgent /> },
  ask: { label: 'Ask', icon: <IconModeAsk /> },
  plan: { label: 'Plan', icon: <IconModePlan /> },
};

function fallbackLabel(mode: string): string {
  return mode ? mode.charAt(0).toUpperCase() + mode.slice(1) : 'Ask';
}

export function ModeChip({ mode }: { mode: string }) {
  const meta = MODE_META[mode];
  return (
    <span className="mode-chip" data-mode={mode}>
      {meta?.icon}
      <span className="mode-chip__label">{meta?.label ?? fallbackLabel(mode)}</span>
    </span>
  );
}
