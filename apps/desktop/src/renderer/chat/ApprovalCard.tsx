import { useMemo, useState } from 'react';

import type { DesktopSuspension } from '../../shared/suspension.js';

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

function planFileLabel(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/');
  return parts[parts.length - 1] || path;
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
  mode,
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
  const options = suspension.clarificationOptions ?? [];
  const planSteps = suspension.plan?.steps ?? [];
  const savedPlanPath = suspension.savedPlanPath?.trim() || undefined;
  const switchToAgent = isPlan || (isHollowPlan && mode === 'plan');
  const [planExpanded, setPlanExpanded] = useState(false);
  const phaseGroups = useMemo(() => groupPlanSteps(planSteps), [planSteps]);

  if (isPlan) {
    const objective = suspension.plan?.objective?.trim() || 'Plan';
    const phaseCount = phaseGroups.length;
    return (
      <div
        className="approval-card approval-card--plan"
        role="dialog"
        aria-label="Plan ready"
      >
        <div className="approval-card__plan-head">
          <span className="approval-card__plan-kicker">Plan</span>
          {savedPlanPath && onOpenPlanFile ? (
            <button
              type="button"
              className="approval-card__plan-open"
              disabled={busy}
              onClick={() => onOpenPlanFile(savedPlanPath)}
              title={savedPlanPath}
            >
              Open
            </button>
          ) : null}
        </div>
        <h3 className="approval-card__plan-title">{objective}</h3>
        <p className="approval-card__plan-meta">
          {phaseCount > 0
            ? `${phaseCount} phase${phaseCount === 1 ? '' : 's'}`
            : `${planSteps.length} step${planSteps.length === 1 ? '' : 's'}`}
          {savedPlanPath ? ` · ${planFileLabel(savedPlanPath)}` : ''}
        </p>
        {planSteps.length > 0 ? (
          <button
            type="button"
            className="approval-card__plan-toggle"
            onClick={() => setPlanExpanded((value) => !value)}
            aria-expanded={planExpanded}
          >
            {planExpanded ? 'Hide steps' : 'Show steps'}
          </button>
        ) : null}
        {planExpanded ? (
          <div className="approval-plan-panel">
            {phaseGroups.length > 0 ? (
              phaseGroups.map((group) => (
                <section key={group.phase} className="approval-plan-phase">
                  <h4>{group.phase}</h4>
                  <ol>
                    {group.items.map((step) => (
                      <li key={step.id}>{step.title}</li>
                    ))}
                  </ol>
                </section>
              ))
            ) : suspension.planText ? (
              <pre className="approval-plan">{suspension.planText}</pre>
            ) : null}
          </div>
        ) : null}
        <div className="approval-actions approval-actions--plan">
          <p className="approval-card__plan-hint">
            Type changes in chat, or switch to Agent to build.
          </p>
          <button
            type="button"
            className="btn-primary"
            disabled={busy}
            onClick={onApprove}
          >
            Switch to Agent
          </button>
        </div>
      </div>
    );
  }

  const title = isHollowPlan
    ? 'Plan'
    : isClarify
      ? 'Clarification needed'
      : isContinue
        ? 'Continue to finish edits'
        : isGrant
          ? 'Workspace access expansion'
          : 'Approval required';

  const prompt = isHollowPlan
    ? 'Review, then switch to Agent to build. Or type a follow-up in chat.'
    : isClarify
      ? options.length > 0
        ? 'Pick a scope below to continue.'
        : (suspension.clarificationPrompt ??
          suspension.rationale ??
          'I need a bit more detail before continuing.')
      : (isContinue
          ? suspension.continuePrompt ?? suspension.rationale
          : suspension.rationale) ??
        'I need a bit more detail before continuing.';

  return (
    <div className="approval-card" role="dialog" aria-label={title}>
      <h3>{title}</h3>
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

      {approval?.arguments ? (
        <pre className="approval-plan">
          {typeof approval.arguments === 'string'
            ? approval.arguments
            : JSON.stringify(approval.arguments, null, 2).slice(0, 1200)}
        </pre>
      ) : null}

      {isClarify && !isHollowPlan && options.length > 0 ? (
        <div className="approval-options">
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              className="btn"
              disabled={busy}
              onClick={() =>
                onClarify(
                  option.description
                    ? `${option.label} — ${option.description}`
                    : option.label,
                )
              }
            >
              {option.label}
            </button>
          ))}
        </div>
      ) : null}

      {(isClarify && !isHollowPlan) || isContinue ? (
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
        {isHollowPlan ? (
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={() => onClarify('go ahead')}
            >
              {switchToAgent ? 'Switch to Agent' : 'Build'}
            </button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={onStop}>
              Stop
            </button>
          </>
        ) : isClarify ? (
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={busy || !clarifyText.trim()}
              onClick={() => onClarify(clarifyText.trim())}
            >
              Submit
            </button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={onStop}>
              Stop
            </button>
          </>
        ) : isContinue ? (
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={() => onContinue(clarifyText.trim() || undefined)}
            >
              Continue
            </button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={onStop}>
              Stop
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={onApprove}
            >
              Approve
            </button>
            <button type="button" className="btn" disabled={busy} onClick={onDeny}>
              Deny
            </button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={onStop}>
              Stop
            </button>
          </>
        )}
      </div>
    </div>
  );
}
