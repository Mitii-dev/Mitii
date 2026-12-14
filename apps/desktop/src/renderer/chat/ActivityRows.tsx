import { useState } from 'react';

import type { DesktopActivityItem } from '../../shared/activity.js';
import {
  IconCheck,
  IconClose,
  IconFile,
  IconFolder,
  IconGit,
  IconGlobe,
  IconPencil,
  IconSearch,
  IconTerminal,
  IconToolGlyph,
} from '../shell/ActivityIcons.js';
import {
  splitPath,
  type ActionRowView,
  type CommandRowView,
  type MetaRowView,
  type RowOutcome,
} from './activityView.js';
import type { ActivityGlyph } from './activityVerbs.js';
import { ToolOutputPane } from './ToolOutputPane.js';

const GLYPH_SIZE = 13;

function GlyphIcon({ glyph }: { glyph: ActivityGlyph }) {
  switch (glyph) {
    case 'terminal':
      return <IconTerminal size={GLYPH_SIZE} />;
    case 'file':
      return <IconFile size={GLYPH_SIZE} />;
    case 'edit':
      return <IconPencil size={GLYPH_SIZE} />;
    case 'search':
      return <IconSearch size={GLYPH_SIZE} />;
    case 'folder':
      return <IconFolder size={GLYPH_SIZE} />;
    case 'git':
      return <IconGit size={GLYPH_SIZE} />;
    case 'web':
      return <IconGlobe size={GLYPH_SIZE} />;
    default:
      return <IconToolGlyph size={GLYPH_SIZE} />;
  }
}

function OutcomeMark({ outcome, reason }: { outcome: RowOutcome; reason?: string }) {
  if (outcome === 'running') {
    return <span className="act-spinner" role="status" aria-label="Running" />;
  }
  if (outcome === 'failed') {
    return (
      <span className="act-outcome act-outcome--failed" title={reason}>
        <IconClose size={11} />
        {reason ? <span className="act-outcome__reason">{reason}</span> : null}
      </span>
    );
  }
  return (
    <span className="act-outcome act-outcome--ok" aria-label="Done">
      <IconCheck size={11} />
    </span>
  );
}

/** A command as it would look in a terminal, with its output behind a toggle. */
export function CommandRow({
  view,
  item,
}: {
  view: CommandRowView;
  item: DesktopActivityItem;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasOutput = (item.output?.length ?? 0) > 0;
  const live = view.outcome === 'running';
  const failed = view.outcome === 'failed';
  const open = hasOutput && (live || failed || expanded);

  return (
    <div className={`act-cmd act-cmd--${view.outcome}`}>
      <button
        type="button"
        className="act-cmd__bar"
        disabled={!hasOutput || live}
        aria-expanded={hasOutput && !live ? open : undefined}
        title={view.command}
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="act-cmd__icon" aria-hidden>
          <IconTerminal size={GLYPH_SIZE} />
        </span>
        <span className="act-cmd__prompt" aria-hidden>
          $
        </span>
        <code className="act-cmd__text">{view.command}</code>
        {hasOutput && !live ? (
          <span className="act-cmd__lines">
            {view.outputLines} {view.outputLines === 1 ? 'line' : 'lines'}
          </span>
        ) : null}
        <OutcomeMark outcome={view.outcome} reason={view.reason} />
        {hasOutput && !live ? (
          <span className="act-cmd__chevron" aria-hidden>
            {open ? '▾' : '▸'}
          </span>
        ) : null}
      </button>
      {hasOutput ? (
        <ToolOutputPane
          segments={item.output ?? []}
          live={live}
          failed={failed}
          expanded={open}
        />
      ) : null}
    </div>
  );
}

function PathChip({ path }: { path: string }) {
  const { dir, name } = splitPath(path);
  return (
    <span className="act-path" title={path}>
      <span className="act-path__name">{name}</span>
      {dir ? <span className="act-path__dir">{dir}</span> : null}
    </span>
  );
}

/** A read / edit / search style action: verb, subject, and the paths it touched. */
export function ActionRow({ view }: { view: ActionRowView }) {
  const shown = view.targets.slice(0, 3);
  const more = view.targets.length - shown.length;
  return (
    <div className={`act-action act-action--${view.outcome}`}>
      <span className="act-action__icon" aria-hidden>
        <GlyphIcon glyph={view.glyph} />
      </span>
      <span className="act-action__verb">{view.verb}</span>
      {view.subject ? (
        <code className="act-action__subject" title={view.subject}>
          {view.subject}
        </code>
      ) : null}
      {shown.map((path) => (
        <PathChip key={path} path={path} />
      ))}
      {more > 0 ? <span className="act-action__more">+{more} more</span> : null}
      {view.extras.map((extra) => (
        <span key={extra} className="act-action__extra">
          {extra}
        </span>
      ))}
      <span className="act-action__spacer" />
      <OutcomeMark outcome={view.outcome} reason={view.reason} />
    </div>
  );
}

/** Quiet bookkeeping line: turn tokens, task progress, context notes. */
export function MetaRow({ view }: { view: MetaRowView }) {
  const percent = view.progress
    ? Math.round((view.progress.done / Math.max(1, view.progress.total)) * 100)
    : 0;
  return (
    <div className={`act-meta act-meta--${view.tone}`}>
      <span className="act-meta__label">{view.label}</span>
      {view.progress ? (
        <>
          <span
            className="act-meta__bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={view.progress.total}
            aria-valuenow={view.progress.done}
          >
            <span className="act-meta__fill" style={{ width: `${percent}%` }} />
          </span>
          <span className="act-meta__chip">
            {view.progress.done}/{view.progress.total}
          </span>
        </>
      ) : null}
      {view.chips.map((chip) => (
        <span key={chip} className="act-meta__chip">
          {chip}
        </span>
      ))}
    </div>
  );
}
