import { useEffect, useRef, useState } from 'react';

import type { DesktopToolOutputSegment } from '../../shared/activity.js';
import { isFollowingEnd } from './feedScroll.js';

interface ToolOutputPaneProps {
  segments: DesktopToolOutputSegment[];
  /** The command is still running: follow the end and show the cursor. */
  live: boolean;
  /** Settled output starts collapsed unless the command failed. */
  failed: boolean;
  /** Controlled open state; the parent then owns the toggle control. */
  expanded?: boolean;
}

function lineCount(segments: DesktopToolOutputSegment[]): number {
  const text = segments.map((segment) => segment.text).join('');
  return text.length === 0 ? 0 : text.replace(/\n$/, '').split('\n').length;
}

/** Terminal-style output shown under the command that produced it. */
export function ToolOutputPane({
  segments,
  live,
  failed,
  expanded: controlled,
}: ToolOutputPaneProps) {
  const [uncontrolled, setExpanded] = useState(false);
  const expanded = controlled ?? uncontrolled;
  const preRef = useRef<HTMLPreElement | null>(null);
  const followingRef = useRef(true);
  const open = live || failed || expanded;
  const lines = lineCount(segments);

  // Follow new output only while the reader has not scrolled up inside it.
  useEffect(() => {
    const el = preRef.current;
    if (!el || !open || !followingRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [segments, open]);

  if (segments.length === 0) return null;

  return (
    <div className="timeline__terminal">
      {controlled === undefined && !live && !failed ? (
        <button
          type="button"
          className="timeline__terminal-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          <span aria-hidden>{expanded ? '▾' : '▸'}</span> Output · {lines}{' '}
          {lines === 1 ? 'line' : 'lines'}
        </button>
      ) : null}
      {open ? (
        <pre
          ref={preRef}
          className={`timeline__terminal-screen${
            live ? ' timeline__terminal-screen--live' : ''
          }`}
          aria-live="off"
          onScroll={(event) => {
            followingRef.current = isFollowingEnd(event.currentTarget);
          }}
        >
          {segments.map((segment, index) => (
            <span
              key={index}
              className={`timeline__terminal-text timeline__terminal-text--${segment.stream}`}
            >
              {segment.text}
            </span>
          ))}
          {live ? <span className="timeline__terminal-caret" aria-hidden /> : null}
        </pre>
      ) : null}
    </div>
  );
}
