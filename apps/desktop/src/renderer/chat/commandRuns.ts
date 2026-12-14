import type { DesktopActivityItem } from '../../shared/activity.js';

/** Commands shown under a finished answer. */
export const FOOTER_COMMAND_LIMIT = 3;

/** Effect class the engine gives to program execution. */
const COMMAND_EFFECT = 'process';

export interface CommandRunView {
  id: string;
  /** The command as the model issued it (argv preview). */
  command: string;
  /** `ok` finished cleanly, `failed` errored or was stopped, `running` unsettled. */
  outcome: 'ok' | 'failed' | 'running';
  /** Short reason such as `timeout`, when the engine gave one. */
  reason?: string;
  output: NonNullable<DesktopActivityItem['output']>;
}

const OK_STATUSES = new Set(['done', 'succeeded', 'completed']);

function outcomeOf(item: DesktopActivityItem): CommandRunView['outcome'] {
  if (item.status === 'running') return 'running';
  return item.status && OK_STATUSES.has(item.status) ? 'ok' : 'failed';
}

/** The most recent commands of a turn, oldest first. */
export function lastCommandRuns(
  items: readonly DesktopActivityItem[],
  limit: number = FOOTER_COMMAND_LIMIT,
): CommandRunView[] {
  const runs: CommandRunView[] = [];
  for (const item of items) {
    if (item.kind !== 'tool' || item.effect !== COMMAND_EFFECT) continue;
    runs.push({
      id: item.id,
      command: item.summary ?? item.title,
      outcome: outcomeOf(item),
      ...(item.reasonCode ? { reason: item.reasonCode } : {}),
      output: item.output ?? [],
    });
  }
  return runs.slice(-limit);
}
