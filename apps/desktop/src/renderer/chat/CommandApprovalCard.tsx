/** Terminal-style approval prompt for a command the agent wants to run. */

import type { CommandApprovalView } from './commandApproval.js';
import { IconTerminal } from '../shell/ActivityIcons.js';

interface CommandApprovalCardProps {
  view: CommandApprovalView;
  busy?: boolean;
  onApprove: () => void;
  onDeny: () => void;
  onStop: () => void;
}

export function CommandApprovalCard({
  view,
  busy,
  onApprove,
  onDeny,
  onStop,
}: CommandApprovalCardProps) {
  return (
    <div
      className="approval-card approval-card--command"
      role="dialog"
      aria-label="Command approval"
    >
      <div className="cmd-approval__head">
        <span className="cmd-approval__title">
          <IconTerminal size={14} />
          Run command
        </span>
        {view.shell ? <span className="cmd-approval__chip">{view.shell}</span> : null}
        <span className="cmd-approval__status">Waiting for approval</span>
      </div>

      <div className="cmd-approval__terminal">
        {view.cwd ? (
          <div className="cmd-approval__cwd" title={view.cwd}>
            {view.cwd}
          </div>
        ) : null}
        <div className="cmd-approval__line">
          <span className="cmd-approval__prompt" aria-hidden>
            $
          </span>
          <code className="cmd-approval__command">{view.command}</code>
        </div>
      </div>

      {view.reasons.length > 0 ? (
        <ul className="cmd-approval__reasons">
          {view.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : null}

      <div className="cmd-approval__actions">
        <button type="button" className="btn btn-ghost btn--sm" disabled={busy} onClick={onStop}>
          Stop
        </button>
        <span className="cmd-approval__spacer" />
        <button type="button" className="btn btn--sm" disabled={busy} onClick={onDeny}>
          Deny
        </button>
        <button type="button" className="btn btn-primary btn--sm" disabled={busy} onClick={onApprove}>
          Run
        </button>
      </div>
    </div>
  );
}
