import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ActivityBarButtonProps = {
  label: string;
  active?: boolean;
  badge?: ReactNode;
  /** Render the label next to the icon instead of only in a hover tooltip. */
  showLabel?: boolean;
  children: ReactNode;
} & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'children' | 'title' | 'aria-label' | 'type'
>;

/** Activity-bar icon control with a mastered hover tooltip. */
export function ActivityBarButton(props: ActivityBarButtonProps) {
  const { label, active, badge, showLabel, children, className, ...rest } =
    props;
  const classes = [
    active ? 'is-active' : undefined,
    showLabel ? 'has-label' : undefined,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      className={classes || undefined}
      aria-label={label}
      {...rest}
    >
      {children}
      {showLabel ? <span className="activity-bar__label">{label}</span> : null}
      {badge}
      {showLabel ? null : (
        <span className="activity-tooltip" aria-hidden="true">
          <span className="activity-tooltip__label">{label}</span>
        </span>
      )}
    </button>
  );
}
