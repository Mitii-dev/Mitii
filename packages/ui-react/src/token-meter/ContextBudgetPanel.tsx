import type { CSSProperties } from 'react';

import { contextSliceColor, formatCompact } from './format.js';
import type { TokenMeterBreakdown } from './types.js';

export interface ContextBudgetPanelProps {
  breakdown: TokenMeterBreakdown | undefined;
  windowTokens: number;
  live?: boolean;
}

const DISPLAY_SECTIONS: Array<{ id: string; label: string }> = [
  { id: 'system', label: 'System' },
  { id: 'rules', label: 'Rules' },
  { id: 'skills', label: 'Skills' },
  { id: 'memory', label: 'Memory' },
  { id: 'mcp', label: 'MCP' },
  { id: 'tools', label: 'Tools' },
  { id: 'repository', label: 'Repository' },
  { id: 'conversation', label: 'Conversation' },
  { id: 'plan', label: 'Plan' },
];

function sectionRows(breakdown: TokenMeterBreakdown | undefined) {
  const byId = new Map(
    (breakdown?.slices ?? []).map((slice) => [slice.id, slice]),
  );
  return DISPLAY_SECTIONS.map((section) => {
    const slice = byId.get(section.id);
    return {
      id: section.id,
      label: slice?.label ?? section.label,
      tokens: slice?.tokens ?? 0,
    };
  });
}

/** Compact context fill plus one bar per prompt section. */
export function ContextBudgetPanel({
  breakdown,
  windowTokens,
  live,
}: ContextBudgetPanelProps) {
  const rows = sectionRows(breakdown);
  const window = Math.max(1, breakdown?.contextWindow || windowTokens || 1);
  const used = breakdown?.totalTokens ?? rows.reduce((sum, row) => sum + row.tokens, 0);
  const fillRatio = breakdown?.fillRatio ?? Math.min(1, used / window);
  const pct = Math.round(fillRatio * 100);
  const peak = Math.max(1, ...rows.map((row) => row.tokens));

  return (
    <section className="token-source-panel" aria-label="Context usage">
      <div className="token-context-usage__header">
        <div className="token-context-usage__title-row">
          <span className="token-context-usage__title">Context</span>
          {live ? (
            <span className="token-context-usage__live">Live</span>
          ) : null}
        </div>
        <div className="token-context-usage__headline">
          <span className="token-context-usage__fill">{pct}%</span>
          <span className="token-context-usage__meta">
            {formatCompact(used)} / {formatCompact(window)}
            {typeof breakdown?.cachedTokens === 'number'
              ? ` · ${formatCompact(breakdown.cachedTokens)} cached`
              : ''}
          </span>
        </div>
      </div>

      <div
        className="token-fill token-fill--segmented"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Context window fill"
      >
        {rows.map((slice) => {
          const share = slice.tokens / window;
          if (share <= 0) return null;
          return (
            <span
              key={slice.id}
              className="token-fill__segment"
              title={`${slice.label}: ${slice.tokens.toLocaleString()} tokens`}
              style={
                {
                  '--token-slice-color': contextSliceColor(slice.id),
                  width: `${Math.max(0.4, Math.min(100, share * 100))}%`,
                } as CSSProperties
              }
            />
          );
        })}
      </div>

      <ul className="token-context-slices">
        {rows.map((slice) => (
          <li key={slice.id} className="token-context-slice">
            <div className="token-context-slice__label">
              <span>{slice.label}</span>
              <span>{formatCompact(slice.tokens)}</span>
            </div>
            <div className="token-context-slice__track">
              <div
                className="token-context-slice__bar"
                style={
                  {
                    '--token-slice-color': contextSliceColor(slice.id),
                    width: `${Math.max(slice.tokens > 0 ? 2 : 0, (slice.tokens / peak) * 100)}%`,
                  } as CSSProperties
                }
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
