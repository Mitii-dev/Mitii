import type { CommandRunView } from './commandRuns.js';
import { ToolOutputPane } from './ToolOutputPane.js';

const OUTCOME_LABEL: Record<CommandRunView['outcome'], string> = {
  ok: 'ok',
  failed: 'failed',
  running: 'running',
};

/** The last commands of a finished turn, shown under the answer. */
export function CommandRunsFooter({ runs }: { runs: CommandRunView[] }) {
  if (runs.length === 0) return null;
  return (
    <section className="command-runs" aria-label="Last commands run">
      <h4 className="command-runs__title">
        {runs.length === 1 ? 'Last command' : `Last ${runs.length} commands`}
      </h4>
      <ol className="command-runs__list">
        {runs.map((run) => (
          <li
            key={run.id}
            className={`command-runs__row command-runs__row--${run.outcome}`}
          >
            <span className="command-runs__line">
              <span className="command-runs__prompt" aria-hidden>
                $
              </span>
              <code className="command-runs__command">{run.command}</code>
              <span className="command-runs__status">
                {OUTCOME_LABEL[run.outcome]}
                {run.reason ? ` · ${run.reason}` : ''}
              </span>
            </span>
            {run.output.length > 0 ? (
              <ToolOutputPane
                segments={run.output}
                live={false}
                failed={run.outcome === 'failed'}
              />
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
