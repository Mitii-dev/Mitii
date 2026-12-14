/** Shown while Agent mode is drafting a plan that still needs Build. */

interface NeedsPlanningCardProps {
  visible: boolean;
}

export function NeedsPlanningCard({ visible }: NeedsPlanningCardProps) {
  if (!visible) return null;
  return (
    <div
      className="needs-planning-card"
      role="status"
      aria-label="This task needs planning"
    >
      <span className="needs-planning-card__pulse" aria-hidden />
      <span className="needs-planning-card__title">Planning</span>
      <span className="needs-planning-card__hint">
        Mitii is writing the plan. Review it, then Build.
      </span>
    </div>
  );
}

export function agentRunNeedsPlanning(input: {
  mode: string;
  busy: boolean;
  messages: Array<{
    role: string;
    activity?: Array<{ title?: string }>;
  }>;
}): boolean {
  if (!input.busy) return false;
  if (input.mode !== 'agent' && input.mode !== 'plan') return false;
  if (input.mode === 'plan') return true;
  const latest = [...input.messages]
    .reverse()
    .find((message) => message.role === 'assistant');
  return Boolean(
    latest?.activity?.some((item) => item.title === 'Route · plan'),
  );
}
