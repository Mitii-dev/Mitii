import type { ReactNode } from 'react';

export interface PendingPlanBannerProps {
  visible: boolean;
  onExecuteInAgent: () => void;
  onDismiss?: () => void;
  /**
   * G3 / D23 — optional staff-review pass in Plan (does not Build).
   */
  onChallenge?: () => void;
  /**
   * G6 — second-agent review in a fresh chat (does not Build).
   */
  onReviewInNewChat?: () => void;
  /**
   * G9 — audit working tree / PR paths against plan targets (Ask; does not Build).
   */
  onAuditVsPlan?: () => void;
  /**
   * Host Research more — re-dig from readiness gaps (does not Build).
   */
  onResearchMore?: () => void;
  /** Disables actions while a run is starting. */
  busy?: boolean;
  /** Sentence shown after the bold "Plan ready." lead. */
  description?: ReactNode;
  /** Primary CTA label (default Build). */
  primaryLabel?: string;
  /** Challenge CTA label (default Challenge plan). */
  challengeLabel?: string;
  /** Review-in-new-chat CTA label (default Review in new chat). */
  reviewInNewChatLabel?: string;
  /** Audit CTA label (default Check vs plan). */
  auditVsPlanLabel?: string;
  /** Research more CTA label (default Research more). */
  researchMoreLabel?: string;
}

const DEFAULT_DESCRIPTION =
  'Type changes in chat, or switch to Agent to build.';

/** Strip shown when a plan is waiting for hand-off to Agent mode. */
export function PendingPlanBanner({
  visible,
  onExecuteInAgent,
  onDismiss,
  onChallenge,
  onReviewInNewChat,
  onAuditVsPlan,
  onResearchMore,
  busy,
  description = DEFAULT_DESCRIPTION,
  primaryLabel = 'Switch to Agent',
  challengeLabel = 'Challenge plan',
  reviewInNewChatLabel = 'Review in new chat',
  auditVsPlanLabel = 'Check vs plan',
  researchMoreLabel = 'Research more',
}: PendingPlanBannerProps) {
  if (!visible) return null;

  return (
    <div className="pending-plan-banner" role="status">
      <div className="pending-plan-banner__text">
        <strong>Plan ready.</strong> {description}
      </div>
      <div className="pending-plan-banner__actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={onExecuteInAgent}
        >
          {primaryLabel}
        </button>
        {onResearchMore ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onResearchMore}
          >
            {researchMoreLabel}
          </button>
        ) : null}
        {onChallenge ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onChallenge}
          >
            {challengeLabel}
          </button>
        ) : null}
        {onReviewInNewChat ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onReviewInNewChat}
          >
            {reviewInNewChatLabel}
          </button>
        ) : null}
        {onAuditVsPlan ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onAuditVsPlan}
          >
            {auditVsPlanLabel}
          </button>
        ) : null}
        {onDismiss ? (
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={onDismiss}
          >
            Dismiss
          </button>
        ) : null}
      </div>
    </div>
  );
}
