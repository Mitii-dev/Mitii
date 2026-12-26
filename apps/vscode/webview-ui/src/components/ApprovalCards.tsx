import type { SuspensionPayload } from '../protocol';

interface ApprovalCardsProps {
  suspension: SuspensionPayload;
  clarifyText: string;
  onClarifyChange: (value: string) => void;
  onSubmitClarify: (answer: string) => void;
  onStop: () => void;
  onApprove: () => void;
  onDeny: () => void;
  /** G3 / D23 — optional plan interrogation; stays in Plan. */
  onChallenge?: () => void;
  onContinue?: (guidance?: string) => void;
  onShowInlineDiff: (approvalId: string) => void;
  onOpenPlanFile?: (path: string) => void;
}

function shortClarifyText(text: string | undefined, max = 480): string | undefined {
  if (!text) return undefined;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return undefined;
  // Host-composed prompts must never render in the card.
  if (
    cleaned.includes('<<<MITII_') ||
    cleaned.startsWith('Workspace file map') ||
    cleaned.startsWith('Pinned file') ||
    cleaned.startsWith('Pinned context:')
  ) {
    return undefined;
  }
  if (cleaned.length > max) return `${cleaned.slice(0, max - 1)}…`;
  return cleaned;
}

function extractField(text: string | undefined, label: string): string | undefined {
  if (!text) return undefined;
  const match = text.match(new RegExp(`^${label}:\\s*(.+)$`, 'im'));
  return match?.[1]?.trim();
}

function extractListSection(
  text: string | undefined,
  heading: string,
  maxItems = 8,
): string[] {
  if (!text) return [];
  const lines = text.split('\n');
  const start = lines.findIndex((line) =>
    new RegExp(`^${heading}:\\s*$`, 'i').test(line.trim()),
  );
  if (start < 0) return [];
  const items: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (/^[A-Z][\w\s]+:\s*/.test(trimmed)) break;
    const item = trimmed.match(/^(?:[-*]|\d+(?:\.\d+)*\.)\s+(.+)$/)?.[1];
    if (item) items.push(item.trim());
    if (items.length >= maxItems) break;
  }
  return items;
}

function compactText(text: string | undefined, max = 900): string | undefined {
  if (!text) return undefined;
  const cleaned = text.trim();
  if (!cleaned) return undefined;
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

function shellQuoteArg(value: string): string {
  if (/^[A-Za-z0-9_./:=@%+-]+$/.test(value)) return value;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function approvalCommandText(approval: SuspensionPayload['approval']): string | undefined {
  const args = approval?.arguments;
  if (
    approval?.toolName === 'run_command' &&
    args &&
    typeof args === 'object' &&
    Array.isArray((args as { argv?: unknown }).argv)
  ) {
    return (args as { argv: unknown[] }).argv
      .map((arg) => shellQuoteArg(String(arg)))
      .join(' ');
  }
  return undefined;
}

function approvalArgumentsText(
  approval: SuspensionPayload['approval'],
): string | undefined {
  if (!approval?.arguments || approvalCommandText(approval)) return undefined;
  try {
    return JSON.stringify(approval.arguments, null, 2);
  } catch {
    return String(approval.arguments);
  }
}

function isHollowPlanNeed(suspension: SuspensionPayload): boolean {
  if (suspension.clarifyOrigin === 'hollow_plan') return true;
  if (suspension.kind !== 'clarification_required') return false;
  const text = `${suspension.clarificationPrompt ?? ''} ${suspension.rationale ?? ''}`.toLowerCase();
  return text.includes('plan needed') || text.includes('plan is needed');
}

export function ApprovalCards({
  suspension,
  clarifyText,
  onClarifyChange,
  onSubmitClarify,
  onStop,
  onApprove,
  onDeny,
  onChallenge: _onChallenge,
  onContinue,
  onShowInlineDiff,
  onOpenPlanFile,
}: ApprovalCardsProps) {
  const isClarify = suspension.kind === 'clarification_required';
  const isHollowPlan = isClarify && isHollowPlanNeed(suspension);
  const isPlan = suspension.kind === 'plan_approval_required';
  const isContinue = suspension.kind === 'continue_required';
  const isGrantExpansion = suspension.kind === 'grant_expansion_required';
  const approval = suspension.approval;
  const options = [...(suspension.clarificationOptions ?? [])].sort(
    (a, b) => Number(Boolean(b.recommended)) - Number(Boolean(a.recommended)),
  );
  const context = suspension.clarificationContext ?? [];
  const planText = suspension.planText;
  const commandText = approvalCommandText(approval);
  const argumentsText = approvalArgumentsText(approval);
  const grantPaths = suspension.grantExpansion?.extraPaths ?? [];

  const prompt = shortClarifyText(
        isContinue
          ? suspension.continuePrompt ?? suspension.rationale
          : suspension.clarificationPrompt,
      ) ??
      (suspension.rationale && !/^mode=/.test(suspension.rationale)
        ? shortClarifyText(suspension.rationale)
        : undefined) ??
      (isPlan
        ? 'Type changes in chat, or switch to Agent to build.'
        : isContinue
          ? 'We need a bit more research before we can start implementing. Mind if we keep looking?'
          : isGrantExpansion
            ? 'Expand workspace access for additional paths, or keep the current grant.'
            : 'I need a bit more detail before continuing.');

  if (isPlan) {
    const phaseCount = Math.max(suspension.plan?.phases?.length ?? 0, 1);
    const savedPlanPath = suspension.plan?.savedPlanPath?.trim();
    return (
      <div className="pending-plan-banner" role="status" aria-label="Plan ready">
        <div className="pending-plan-banner__text">
          <strong>Plan ready</strong>
          <span className="pending-plan-banner__count">
            {` · ${phaseCount} phase${phaseCount === 1 ? '' : 's'}`}
          </span>
        </div>
        <div className="pending-plan-banner__actions">
          {savedPlanPath && onOpenPlanFile ? (
            <button
              type="button"
              className="btn ghost"
              onClick={() => onOpenPlanFile(savedPlanPath)}
              title={savedPlanPath}
              aria-label="Open plan"
            >
              ↗
            </button>
          ) : null}
          <button type="button" className="btn" onClick={onApprove}>
            Build
          </button>
        </div>
      </div>
    );
  }

  const title = isHollowPlan
    ? 'Plan needs repair'
    : isClarify
      ? 'Clarification needed'
      : isPlan
        ? 'Plan'
        : isContinue
          ? 'A bit more research needed'
          : isGrantExpansion
            ? 'Workspace access expansion'
            : 'Approval required';

  return (
    <div className="card approval-card">
      <h3>{title}</h3>
      {isClarify && context.length > 0 ? (
        <ul className="approval-card__context">
          {context.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      <p className="approval-card__prompt">{prompt}</p>
      {!isClarify && !isPlan && !isContinue && !isGrantExpansion && approval ? (
        <div className="approval-meta">
          <span className="mono">{approval.toolName}</span>
          {approval.paths?.length ? (
            <span className="mono">{approval.paths.join(', ')}</span>
          ) : null}
        </div>
      ) : null}
      {isGrantExpansion && grantPaths.length > 0 ? (
        <div className="approval-meta">
          <span className="mono">{grantPaths.slice(0, 8).join(', ')}</span>
          {grantPaths.length > 8 ? (
            <span className="mono">+{grantPaths.length - 8} more</span>
          ) : null}
        </div>
      ) : null}
      {!isClarify && !isPlan && !isContinue && !isGrantExpansion && commandText ? (
        <div className="approval-command">
          <span>Command to run</span>
          <pre className="approval-plan__raw approval-plan__raw--command">
            {commandText}
          </pre>
        </div>
      ) : null}
      {!isClarify &&
      !isPlan &&
      !isContinue &&
      !isGrantExpansion &&
      argumentsText ? (
        <div className="approval-command">
          <span>Tool arguments</span>
          <pre className="approval-plan__raw approval-plan__raw--command">
            {compactText(argumentsText, 1200)}
          </pre>
        </div>
      ) : null}
      {!isClarify &&
      !isContinue &&
      !isGrantExpansion &&
      approval?.proposedText ? (
        <pre className="approval-plan__raw approval-plan__raw--diff">
          {compactText(approval.proposedText, 1200)}
        </pre>
      ) : null}
      {isHollowPlan || isClarify ? (
        <>
          {options.length > 0 ? (
            <div className="clarify-options" role="group" aria-label="Choices">
              {options.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={`clarify-option${option.recommended ? ' clarify-option--recommended' : ''}`}
                  onClick={() => onSubmitClarify(option.id)}
                >
                  <span className="clarify-option__label">
                    {option.recommended ? 'Recommended · ' : ''}
                    {option.label}
                  </span>
                  {option.reason || option.description ? (
                    <span className="clarify-option__desc">
                      {option.reason ?? option.description}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
          <textarea
            rows={3}
            value={clarifyText}
            onChange={(e) => onClarifyChange(e.target.value)}
            placeholder={
              options.length > 0
                ? 'Or type your own answer…'
                : 'Your answer'
            }
          />
          <div className="card-actions">
            <button
              type="button"
              className="btn"
              onClick={() => onSubmitClarify(clarifyText)}
              disabled={!clarifyText.trim()}
            >
              Submit
            </button>
            <button type="button" className="btn ghost" onClick={onStop}>
              Stop
            </button>
          </div>
        </>
      ) : isContinue ? (
        <>
          <textarea
            rows={2}
            value={clarifyText}
            onChange={(e) => onClarifyChange(e.target.value)}
            placeholder="Optional: any tips on where to look?"
          />
          <div className="card-actions">
            <button
              type="button"
              className="btn"
              onClick={() => onContinue?.(clarifyText.trim() || undefined)}
            >
              Continue
            </button>
            <button type="button" className="btn ghost" onClick={onStop}>
              Stop here
            </button>
          </div>
        </>
      ) : isGrantExpansion ? (
        <div className="card-actions">
          <button type="button" className="btn" onClick={onApprove}>
            Expand access
          </button>
          <button type="button" className="btn ghost" onClick={onDeny}>
            Keep current grant
          </button>
        </div>
      ) : (
        <div className="card-actions">
          <button type="button" className="btn" onClick={onApprove}>
            {isPlan ? 'Build' : 'Approve'}
          </button>
          {!isPlan ? (
            <button type="button" className="btn ghost" onClick={onDeny}>
              Deny
            </button>
          ) : null}
          {!isPlan && approval?.approvalId ? (
            <button
              type="button"
              className="btn ghost"
              onClick={() => onShowInlineDiff(approval.approvalId)}
            >
              Open inline diff
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
