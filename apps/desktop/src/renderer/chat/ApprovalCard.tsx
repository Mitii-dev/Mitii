import { useMemo, useState } from 'react';

import type { DesktopSuspension } from '../../shared/suspension.js';
import { DiffView } from '../explorer/DiffView.js';
import { buildPatchPreview } from './patchPreview.js';
import { describeCommandApproval } from './commandApproval.js';
import { CommandApprovalCard } from './CommandApprovalCard.js';

interface ApprovalCardProps {
  suspension: DesktopSuspension;
  busy?: boolean;
  /** Composer mode — Build / Switch to Agent implements in Agent. */
  mode?: string;
  onApprove: () => void;
  onDeny: () => void;
  /** G3 / D23 — optional plan interrogation; stays in Plan. */
  onChallenge?: () => void;
  onClarify: (answer: string) => void;
  onContinue: (guidance?: string) => void;
  onStop: () => void;
  /** Open the saved `.mitii/plans/*.md` companion file. */
  onOpenPlanFile?: (path: string) => void;
}

function isHollowPlanNeed(suspension: DesktopSuspension): boolean {
  if (suspension.clarifyOrigin === 'hollow_plan') return true;
  if (suspension.kind !== 'clarification_required') return false;
  const text = `${suspension.clarificationPrompt ?? ''} ${suspension.rationale ?? ''}`.toLowerCase();
  return text.includes('plan needed') || text.includes('plan is needed');
}

function groupPlanSteps(
  steps: NonNullable<DesktopSuspension['plan']>['steps'],
): Array<{ phase: string; items: typeof steps }> {
  const groups: Array<{ phase: string; items: typeof steps }> = [];
  for (const step of steps) {
    const split = step.title.indexOf(': ');
    const phase = split > 0 ? step.title.slice(0, split) : 'Plan';
    const title = split > 0 ? step.title.slice(split + 2) : step.title;
    const item = { ...step, title };
    const last = groups[groups.length - 1];
    if (last && last.phase === phase) {
      last.items.push(item);
    } else {
      groups.push({ phase, items: [item] });
    }
  }
  return groups;
}

export function ApprovalCard({
  suspension,
  busy,
  mode: _mode,
  onApprove,
  onDeny,
  onClarify,
  onContinue,
  onStop,
  onOpenPlanFile,
}: ApprovalCardProps) {
  const [clarifyText, setClarifyText] = useState('');
  const isClarify = suspension.kind === 'clarification_required';
  const isHollowPlan = isClarify && isHollowPlanNeed(suspension);
  const isPlan = suspension.kind === 'plan_approval_required';
  const isContinue = suspension.kind === 'continue_required';
  const isGrant = suspension.kind === 'grant_expansion_required';
  const approval = suspension.approval;
  const options = [...(suspension.clarificationOptions ?? [])].sort(
    (a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)),
  );
  const context = suspension.clarificationContext ?? [];
  const planSteps = suspension.plan?.steps ?? [];
  const savedPlanPath = suspension.savedPlanPath?.trim() || undefined;
  const phaseGroups = useMemo(() => groupPlanSteps(planSteps), [planSteps]);
  const patchPreview = useMemo(
    () => (approval?.toolName === 'apply_patch' ? buildPatchPreview(approval.arguments) : []),
    [approval],
  );

  if (isPlan) {
    const phaseCount = Math.max(
      suspension.plan?.phaseCount ?? phaseGroups.length,
      1,
    );
    return (
      <div
        className="approval-card approval-card--plan"
        role="dialog"
        aria-label="Plan ready"
      >
        <div className="approval-card__plan-head">
          <span className="approval-card__plan-kicker">Plan ready</span>
          <span className="pending-plan-banner__count">
            {`${phaseCount} phase${phaseCount === 1 ? '' : 's'}`}
          </span>
        </div>
        {suspension.plan?.objective ? (
          <p className="approval-card__plan-title">{suspension.plan.objective}</p>
        ) : null}
        {savedPlanPath ? (
          <p className="approval-card__plan-meta" title={savedPlanPath}>
            {savedPlanPath}
          </p>
        ) : null}
        {phaseGroups.length > 0 ? (
          <div className="approval-plan-panel">
            {phaseGroups.map((group) => (
              <div className="approval-plan-phase" key={group.phase}>
                <h4>{group.phase}</h4>
                <ol>
                  {group.items.map((step) => (
                    <li key={step.id}>
                      <strong>{step.title}</strong>
                      {step.detail ? ` — ${step.detail}` : ''}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        ) : null}
        <div className="approval-actions approval-actions--plan">
          <p className="approval-card__plan-hint">
            Review the plan, then Build to execute it.
          </p>
          <div className="pending-plan-banner__actions">
            {savedPlanPath && onOpenPlanFile ? (
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => onOpenPlanFile(savedPlanPath)}
                title={savedPlanPath}
                aria-label="Open plan"
              >
                Open plan
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={onApprove}
            >
              Build
            </button>
          </div>
        </div>
      </div>
    );
  }

  const commandView =
    approval && !isClarify && !isContinue && !isGrant
      ? describeCommandApproval(suspension)
      : null;
  if (commandView) {
    return (
      <CommandApprovalCard
        view={commandView}
        busy={busy}
        onApprove={onApprove}
        onDeny={onDeny}
        onStop={onStop}
      />
    );
  }

  const title = isHollowPlan
    ? 'Plan needs repair'
    : isClarify
      ? 'Clarification needed'
      : isContinue
        ? 'Continue to finish edits'
        : isGrant
          ? 'Workspace access expansion'
          : 'Approval required';

  const prompt = isClarify
    ? (suspension.clarificationPrompt ??
      suspension.rationale ??
      'I need a bit more detail before continuing.')
    : (isContinue
        ? suspension.continuePrompt ?? suspension.rationale
        : suspension.rationale) ??
      'I need a bit more detail before continuing.';

  return (
    <div className="approval-card" role="dialog" aria-label={title}>
      <h3>{title}</h3>
      {isClarify && context.length > 0 ? (
        <ul className="approval-card__context">
          {context.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {prompt ? <p className="approval-card__prompt">{prompt}</p> : null}

      {!isClarify && !isContinue && !isGrant && approval ? (
        <div className="approval-meta">
          <span className="mono">{approval.toolName}</span>
          {approval.paths?.length ? (
            <span className="mono">{approval.paths.join(', ')}</span>
          ) : null}
        </div>
      ) : null}

      {isGrant && suspension.grantExpansion?.extraPaths?.length ? (
        <div className="approval-meta">
          <span className="mono">
            {suspension.grantExpansion.extraPaths.slice(0, 8).join(', ')}
          </span>
        </div>
      ) : null}

      {patchPreview.length > 0 ? (
        <div className="approval-patch" aria-label="Proposed changes">
          {patchPreview.map((file) => (
            <section className="approval-patch__file" key={file.path}>
              <header className="approval-patch__head">
                <span className="approval-patch__path mono" title={file.path}>
                  {file.path}
                </span>
                <span className="diff-add">+{file.additions}</span>
                <span className="diff-del">−{file.deletions}</span>
              </header>
              <DiffView content={file.diff} numbered={false} />
            </section>
          ))}
        </div>
      ) : approval?.arguments ? (
        <pre className="approval-plan">
          {typeof approval.arguments === 'string'
            ? approval.arguments
            : JSON.stringify(approval.arguments, null, 2).slice(0, 1200)}
        </pre>
      ) : null}

      {isClarify && options.length > 0 ? (
        <div className="approval-options">
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`btn${option.recommended ? ' btn-primary' : ''}`}
              disabled={busy}
              onClick={() => onClarify(option.id)}
            >
              <span className="approval-option__label">
                {option.recommended ? 'Recommended · ' : ''}
                {option.label}
              </span>
              {option.description || option.reason ? (
                <span className="approval-option__desc">
                  {option.reason ?? option.description}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {isClarify || isContinue ? (
        <div className="approval-clarify">
          <textarea
            value={clarifyText}
            disabled={busy}
            placeholder={isContinue ? 'Optional guidance…' : 'Type your answer…'}
            rows={3}
            onChange={(e) => setClarifyText(e.target.value)}
          />
        </div>
      ) : null}

      <div className="approval-actions">
        {isHollowPlan || isClarify ? (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !clarifyText.trim()}
              onClick={() => onClarify(clarifyText.trim())}
            >
              Submit
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onStop}>
              Stop
            </button>
          </>
        ) : isContinue ? (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => onContinue(clarifyText.trim() || undefined)}
            >
              Continue
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onStop}>
              Stop
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={onApprove}
            >
              Approve
            </button>
            <button type="button" className="btn" disabled={busy} onClick={onDeny}>
              Deny
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={onStop}>
              Stop
            </button>
          </>
        )}
      </div>
    </div>
  );
}
