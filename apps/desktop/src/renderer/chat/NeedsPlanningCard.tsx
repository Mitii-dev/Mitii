/** Shown while Agent mode is drafting a plan that still needs Build. */

interface NeedsPlanningCardProps {
  visible: boolean;
}

export function NeedsPlanningCard({ visible }: NeedsPlanningCardProps) {
  if (!visible) return null;
  return (
    <div
      className="approval-card needs-planning-card"
      role="status"
      aria-label="This task needs planning"
    >
      <h3>This task needs planning</h3>
      <p className="approval-card__prompt">
        Mitii is researching and writing the plan. Review it, then Build to
        execute.
      </p>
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
