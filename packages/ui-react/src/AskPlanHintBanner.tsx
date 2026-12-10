export interface AskPlanHintBannerProps {
  visible: boolean;
  busy?: boolean;
  onSwitchToPlan: () => void;
  onDismiss?: () => void;
}

/** Ask-mode nudge: complex ask → Switch to Plan (host-only). */
export function AskPlanHintBanner({
  visible,
  busy,
  onSwitchToPlan,
  onDismiss,
}: AskPlanHintBannerProps) {
  if (!visible) return null;

  return (
    <div className="ask-plan-hint-banner" role="status">
      <div className="ask-plan-hint-banner__text">
        <strong>Looks like Plan work.</strong> Switch to Plan for research → MD
        plan → Build instead of answering only.
      </div>
      <div className="ask-plan-hint-banner__actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy}
          onClick={onSwitchToPlan}
        >
          Switch to Plan
        </button>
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
