import { formatCompact } from './format.js';
import type { TokenMeterBreakdown, TokenMeterTurn, TokenMeterUsage } from './types.js';

export type LiveStatsLayout = 'compact' | 'full';

export interface UsageStatsProps {
  usage: TokenMeterUsage;
  sessionTotal: number;
  latestCall: TokenMeterTurn | undefined;
  breakdown: TokenMeterBreakdown | undefined;
  windowTokens: number;
  /** Kept so hosts can still pass the previous layout prop. */
  liveStatsLayout: LiveStatsLayout;
}

/** Compact session totals for the token popover. */
export function UsageStats({
  usage,
  sessionTotal,
  latestCall,
}: UsageStatsProps) {
  const latestInput = latestCall?.inputTokens ?? usage.lastPromptTokens;
  const latestOutput = latestCall?.outputTokens ?? usage.lastResponseTokens;

  return (
    <dl className="token-popover__stats token-popover__stats--compact" aria-label="Token totals">
      <div>
        <dt>Total</dt>
        <dd>{formatCompact(sessionTotal)}</dd>
      </div>
      <div>
        <dt>Sent</dt>
        <dd>{formatCompact(usage.inputTokensTotal)}</dd>
      </div>
      <div>
        <dt>Received</dt>
        <dd>{formatCompact(usage.outputTokensTotal)}</dd>
      </div>
      <div>
        <dt>Latest</dt>
        <dd>
          {formatCompact(latestInput)} / {formatCompact(latestOutput)}
        </dd>
      </div>
    </dl>
  );
}
