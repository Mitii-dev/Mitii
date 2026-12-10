/**
 * Secondary Fix verification control — never replaces the Plan strip.
 */

export interface VerifyRepairOfferProps {
  /** Short label, e.g. "api.test.js · 2 failed". */
  title?: string;
  /** Optional longer detail (command / full note) for tooltip only. */
  detail?: string;
  busy?: boolean;
  onFix: () => void;
  onDismiss?: () => void;
}

export function VerifyRepairOffer({
  title,
  detail,
  busy = false,
  onFix,
  onDismiss,
}: VerifyRepairOfferProps) {
  const note = title?.trim() || 'Verification failed';
  const tip = detail?.trim() || note;

  return (
    <div className="verify-repair-offer">
      <p className="verify-repair-offer__note" title={tip}>
        {note}
      </p>
      <div className="verify-repair-offer__actions">
        {onDismiss ? (
          <button
            type="button"
            className="verify-repair-offer__dismiss"
            disabled={busy}
            onClick={onDismiss}
          >
            Dismiss
          </button>
        ) : null}
        <button
          type="button"
          className="verify-repair-offer__fix"
          disabled={busy}
          title={tip}
          aria-label={`Fix verification: ${note}`}
          onClick={onFix}
        >
          Fix verification
        </button>
      </div>
    </div>
  );
}
