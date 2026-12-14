/** Empty-chat landing: dotted canvas, logo mark and mode quick-start cards. */

import type { ReactNode } from 'react';
import { composerModeColor } from '@mitii/ui-react';
import logoUrl from '../assets/mitii-logo.svg';
import type { DesktopAgentMode } from '../../shared/protocol.js';
import {
  IconModeAgent,
  IconModeAsk,
  IconModePlan,
} from '../shell/ActivityIcons.js';

const QUICK_MODES: ReadonlyArray<{
  id: Extract<DesktopAgentMode, 'ask' | 'plan' | 'agent'>;
  title: string;
  hint: string;
  icon: ReactNode;
}> = [
  { id: 'ask', title: 'Ask', hint: 'Read-only answers', icon: <IconModeAsk size={15} /> },
  { id: 'plan', title: 'Plan', hint: 'Propose a plan first', icon: <IconModePlan size={15} /> },
  { id: 'agent', title: 'Agent', hint: 'Build with approvals', icon: <IconModeAgent size={15} /> },
];

export function ChatHero({
  mode,
  onModeChange,
}: {
  mode: DesktopAgentMode;
  onModeChange: (mode: DesktopAgentMode) => void;
}) {
  return (
    <div className="hero">
      <div className="hero__grid" aria-hidden />
      <div className="hero__content">
        <div className="hero__mark">
          <img src={logoUrl} alt="" width={56} height={56} draggable={false} />
        </div>
        <h1>Mitii</h1>
        <p>Local-first coding agent. Ask, plan, or let it build.</p>
        <div className="hero__modes" role="group" aria-label="Start in a mode">
          {QUICK_MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="hero__mode"
              aria-pressed={mode === item.id}
              style={{ ['--hero-mode-color' as string]: composerModeColor(item.id) }}
              onClick={() => onModeChange(item.id)}
            >
              <span className="hero__mode-icon" aria-hidden>
                {item.icon}
              </span>
              <span className="hero__mode-title">{item.title}</span>
              <span className="hero__mode-hint">{item.hint}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
