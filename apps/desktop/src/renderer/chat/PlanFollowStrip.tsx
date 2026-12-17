/**
 * Compact phase line during plan execute.
 */

import { useState, type CSSProperties } from 'react';

export type PlanFollowStepStatus =
  | 'pending'
  | 'active'
  | 'done'
  | 'skipped'
  | 'paused'
  | 'blocked'
  | string;

export interface PlanFollowStep {
  id: string;
  title: string;
  status: PlanFollowStepStatus;
  detail?: string;
}

export interface PlanFollowView {
  objective?: string;
  title?: string;
  steps?: PlanFollowStep[];
  savedPlanPath?: string;
}

export interface PlanFollowStripProps {
  plan: PlanFollowView | null;
  running?: boolean;
  onOpenPlanFile?: (path: string) => void;
  onContinueNext?: () => void;
  onSendSelectedToNewAgent?: (steps: PlanFollowStep[]) => void;
  onDismiss?: () => void;
}

export function stepSelectable(status: PlanFollowStepStatus): boolean {
  return status !== 'done' && status !== 'skipped';
}

interface CurrentPlanStep {
  step: PlanFollowStep;
  index: number;
  total: number;
  complete: boolean;
}

export function currentPlanStep(
  plan: PlanFollowView | null,
  _running = false,
): CurrentPlanStep | null {
  const steps = plan?.steps ?? [];
  if (steps.length === 0) return null;

  const activeIndex = steps.findIndex(
    (step) =>
      step.status === 'active' ||
      step.status === 'paused' ||
      step.status === 'blocked',
  );
  if (activeIndex >= 0) {
    return {
      step: steps[activeIndex]!,
      index: activeIndex,
      total: steps.length,
      complete: false,
    };
  }

  const nextIndex = steps.findIndex(
    (step) => step.status !== 'done' && step.status !== 'skipped',
  );
  if (nextIndex >= 0) {
    return {
      step: steps[nextIndex]!,
      index: nextIndex,
      total: steps.length,
      complete: false,
    };
  }

  return {
    step: steps[steps.length - 1]!,
    index: steps.length - 1,
    total: steps.length,
    complete: steps.every(
      (step) => step.status === 'done' || step.status === 'skipped',
    ),
  };
}

/** Continue only for paused or blocked phase walls. */
export function planFollowNeedsContinue(
  plan: PlanFollowView | null,
  running = false,
): boolean {
  const current = currentPlanStep(plan, running);
  return Boolean(
    !running &&
      current &&
      !current.complete &&
      (current.step.status === 'paused' || current.step.status === 'blocked'),
  );
}

export function PlanFollowStrip({
  plan,
  running = false,
  onOpenPlanFile,
  onContinueNext,
}: PlanFollowStripProps) {
  const [expanded, setExpanded] = useState(false);
  const current = currentPlanStep(plan, running);
  if (!plan) return null;
  if (!running && current?.complete) return null;

  const steps = plan.steps ?? [];
  const showContinue =
    !running &&
    Boolean(onContinueNext) &&
    (current?.step.status === 'paused' || current?.step.status === 'blocked');
  const stateLabel =
    current?.step.status === 'paused'
      ? 'Paused'
      : current?.step.status === 'blocked'
        ? 'Blocked'
        : null;

  return (
    <section
      className="plan-follow-strip"
      aria-label="Current plan phase"
      style={{ '--plan-follow-accent': 'var(--mitii-accent)' } as CSSProperties}
    >
      <div className="plan-follow-strip__top">
        <div className="plan-follow-strip__heading">
          <span className="plan-follow-strip__mark" aria-hidden>
            ●
          </span>
          <span className="plan-follow-strip__count">
            {current ? `${current.index + 1}/${current.total}` : `${steps.length}`}
          </span>
          <span className="plan-follow-strip__title">
            {current ? current.step.title : plan.objective || plan.title || 'Plan'}
          </span>
          {stateLabel ? (
            <span
              className={`plan-follow-strip__state plan-follow-strip__state--${current?.step.status}`}
            >
              {stateLabel}
            </span>
          ) : null}
        </div>
        <div className="plan-follow-strip__actions">
          <button
            type="button"
            className="btn btn-ghost plan-follow-strip__chevron"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse phases' : 'Expand phases'}
          >
            {expanded ? '⌃' : '⌄'}
          </button>
          {plan.savedPlanPath && onOpenPlanFile ? (
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onOpenPlanFile(plan.savedPlanPath!)}
              title={`Open ${plan.savedPlanPath}`}
              aria-label="Open plan"
            >
              ↗
            </button>
          ) : null}
        </div>
      </div>
      {showContinue ? (
        <div className="plan-follow-strip__cta">
          <button type="button" className="btn btn-primary" onClick={onContinueNext}>
            Continue
          </button>
        </div>
      ) : null}
      {expanded && steps.length > 0 ? (
        <ol className="plan-follow-strip__steps">
          {steps.map((step, index) => (
            <li
              key={step.id}
              className={`plan-follow-strip__steps-item plan-follow-strip__steps-item--${step.status}`}
              aria-current={step.status === 'active' ? 'step' : undefined}
            >
              <span className="plan-follow-strip__steps-index">{index + 1}</span>
              <span className="plan-follow-strip__steps-title">{step.title}</span>
              {step.status === 'done' ? (
                <span className="plan-follow-strip__steps-status">Done</span>
              ) : step.status === 'paused' || step.status === 'blocked' ? (
                <span className="plan-follow-strip__steps-status">
                  {step.status === 'paused' ? 'Paused' : 'Blocked'}
                </span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  );
}
