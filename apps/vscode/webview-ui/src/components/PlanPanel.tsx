import type { CSSProperties } from 'react';
import { useState } from 'react';

import { modeColor } from '../modeColors';
import { phaseRowsFromPlan, type PlanPhaseRow } from '../planFollowState';
import type { PlanView } from '../protocol';

interface PlanFollowStripProps {
  plan: PlanView | null;
  running?: boolean;
  onOpenPlanFile?: (path: string) => void;
  onContinueNext?: () => void;
  onSendSelectedToNewAgent?: (
    steps: Array<{ id: string; title: string; detail?: string }>,
  ) => void;
}

function currentPhase(
  rows: PlanPhaseRow[],
): { row: PlanPhaseRow; index: number } | null {
  if (rows.length === 0) return null;
  const activeIndex = rows.findIndex(
    (row) => row.status === 'active' || row.status === 'paused' || row.status === 'blocked',
  );
  if (activeIndex >= 0) return { row: rows[activeIndex]!, index: activeIndex };
  const nextIndex = rows.findIndex(
    (row) => row.status !== 'done' && row.status !== 'skipped',
  );
  if (nextIndex >= 0) return { row: rows[nextIndex]!, index: nextIndex };
  return { row: rows[rows.length - 1]!, index: rows.length - 1 };
}

export function PlanFollowStrip({
  plan,
  running = false,
  onOpenPlanFile,
  onContinueNext,
}: PlanFollowStripProps) {
  const [expanded, setExpanded] = useState(false);
  if (!plan) return null;
  const rows = phaseRowsFromPlan(plan);
  if (rows.length === 0) return null;
  if (!running && rows.every((row) => row.status === 'done' || row.status === 'skipped')) {
    return null;
  }
  const current = currentPhase(rows);
  const showContinue =
    !running &&
    Boolean(onContinueNext) &&
    (current?.row.status === 'paused' || current?.row.status === 'blocked');
  const style = {
    '--plan-follow-accent': modeColor('plan'),
  } as CSSProperties;

  return (
    <section className="plan-follow" aria-label="Current plan phase" style={style}>
      <div className="plan-follow__top">
        <div className="plan-follow__heading">
          <span className="plan-follow__mark" aria-hidden>
            ●
          </span>
          <span className="plan-follow__count">
            {current ? `${current.index + 1}/${rows.length}` : `${rows.length}`}
          </span>
          <span className="plan-follow__title">
            {current ? current.row.title : plan.objective || plan.title}
          </span>
          {current?.row.status === 'paused' || current?.row.status === 'blocked' ? (
            <span className="plan-follow__state">
              {current.row.status === 'paused' ? 'Paused' : 'Blocked'}
            </span>
          ) : null}
        </div>
        <div className="plan-follow__actions">
          <button
            type="button"
            className="plan-follow__toggle"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse phases' : 'Expand phases'}
          >
            {expanded ? '⌃' : '⌄'}
          </button>
          {plan.savedPlanPath && onOpenPlanFile ? (
            <button
              type="button"
              className="plan-follow__location"
              onClick={() => onOpenPlanFile(plan.savedPlanPath!)}
              title={`Open ${plan.savedPlanPath}`}
              aria-label="Open plan"
            >
              ↗
            </button>
          ) : null}
          {showContinue ? (
            <button
              type="button"
              className="plan-follow__continue"
              onClick={onContinueNext}
            >
              Continue
            </button>
          ) : null}
        </div>
      </div>
      {expanded ? (
        <ol className="plan-follow__steps">
          {rows.map((row) => (
            <li
              key={row.id}
              className={`plan-follow__steps-item plan-follow__steps-item--${row.status}`}
              aria-current={row.status === 'active' ? 'step' : undefined}
            >
              <span className="plan-follow__steps-title">{row.title}</span>
              {row.status === 'done' ? (
                <span className="plan-follow__steps-status">Done</span>
              ) : row.status === 'paused' || row.status === 'blocked' ? (
                <span className="plan-follow__steps-status">
                  {row.status === 'paused' ? 'Paused' : 'Blocked'}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
