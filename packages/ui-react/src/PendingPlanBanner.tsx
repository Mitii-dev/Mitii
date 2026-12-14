import type { ReactNode } from 'react';

export interface PendingPlanBannerProps {
  visible: boolean;
  onExecuteInAgent: () => void;
  onDismiss?: () => void;
  onChallenge?: () => void;
  onReviewInNewChat?: () => void;
  onAuditVsPlan?: () => void;
  onResearchMore?: () => void;
  busy?: boolean;
  description?: ReactNode;
  primaryLabel?: string;
  challengeLabel?: string;
  reviewInNewChatLabel?: string;
  auditVsPlanLabel?: string;
  researchMoreLabel?: string;
  phaseCount?: number;
  onOpenPlan?: () => void;
}

/** Compact Plan ready bar shown while a visible plan awaits Build. */
export function PendingPlanBanner({
  visible,
  onExecuteInAgent,
  busy,
  primaryLabel = 'Build',
  phaseCount,
  onOpenPlan,
}: PendingPlanBannerProps) {
  if (!visible) return null;
  const count = phaseCount && phaseCount > 0 ? phaseCount : undefined;

  return (
    <div className="pending-plan-banner" role="status">
      <div className="pending-plan-banner__text">
        <strong>Plan ready</strong>
        {count ? (
          <span className="pending-plan-banner__count">
            {` · ${count} phase${count === 1 ? '' : 's'}`}
          </span>
        ) : null}
      </div>
      <div className="pending-plan-banner__actions">
        {onOpenPlan ? (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={onOpenPlan}
            aria-label="Open plan"
          >
            ↗
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={onExecuteInAgent}
        >
          {primaryLabel}
        </button>
      </div>
    </div>
  );
}
