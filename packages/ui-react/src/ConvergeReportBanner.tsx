import type { ConvergeOfferView } from '@mitii/ui-core';

export interface ConvergeReportBannerProps {
  offer: ConvergeOfferView | null;
  busy?: boolean;
  onContinueFromGaps?: () => void;
  /**
   * G11 — fresh-context adversarial review (report-only Agent ask).
   */
  onAdversarialReview?: () => void;
  onDismiss?: () => void;
  /** Adversarial CTA label (default Adversarial review). */
  adversarialLabel?: string;
}

/** Strip shown after Agent finish when W10 converge reports converged or gaps. */
export function ConvergeReportBanner({
  offer,
  busy,
  onContinueFromGaps,
  onAdversarialReview,
  onDismiss,
  adversarialLabel = 'Adversarial review',
}: ConvergeReportBannerProps) {
  if (!offer) return null;

  const gaps = offer.status === 'gaps';
  const lead = gaps ? 'Gaps vs plan.' : 'Converged.';
  const showContinue = gaps && onContinueFromGaps;

  return (
    <div className="converge-report-banner" role="status">
      <div className="converge-report-banner__text">
        <strong>{lead}</strong> {offer.summaryMarkdown}
      </div>
      <div className="converge-report-banner__actions">
        {showContinue ? (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={onContinueFromGaps}
          >
            Continue from gaps
          </button>
        ) : null}
        {onAdversarialReview ? (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={onAdversarialReview}
          >
            {adversarialLabel}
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
