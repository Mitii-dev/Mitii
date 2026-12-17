/** Progress-style memory capacity bars. */

import type { MemoryAnalyticsBar } from './memoryAnalytics.js';

export function MemoryAnalyticsBars({
  bars,
}: {
  bars: readonly MemoryAnalyticsBar[];
}) {
  return (
    <div className="memory-analytics" aria-label="Memory analytics">
      {bars.map((bar) => (
        <div key={bar.id} className="memory-analytics__row">
          <div className="memory-analytics__meta">
            <span className="memory-analytics__label">{bar.label}</span>
            <span className="memory-analytics__value">{bar.valueLabel}</span>
          </div>
          <div
            className="memory-analytics__track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={bar.percent}
            aria-label={bar.hint ?? bar.label}
            title={bar.hint}
          >
            <span
              className={`memory-analytics__fill memory-analytics__fill--${bar.id}`}
              style={{ width: `${bar.percent}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
