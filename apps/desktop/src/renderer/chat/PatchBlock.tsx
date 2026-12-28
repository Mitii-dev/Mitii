import { useMemo, useState } from 'react';

import type { DesktopFileChangeEntry } from '../../shared/fileChanges.js';
import { highlightFence, languageFromPath } from '../explorer/codeHighlight.js';
import { IconChevronDown, IconChevronRight, IconFile } from '../shell/ActivityIcons.js';
import { splitPath } from './activityView.js';
import { patchBodyLines } from './patchBlocks.js';

const COLLAPSED_LINES = 14;

function LineCode({ text, language }: { text: string; language: string }) {
  const html = useMemo(() => highlightFence(text, language), [text, language]);
  if (html === null) return <code className="act-patch__code">{text || ' '}</code>;
  return (
    <code
      className={`act-patch__code language-${language} hljs`}
      dangerouslySetInnerHTML={{ __html: html || ' ' }}
    />
  );
}

/** An applied change as a code block: file header, then added/removed lines. */
export function PatchBlock({
  file,
  onOpenFile,
}: {
  file: DesktopFileChangeEntry;
  onOpenFile?: (path: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const lines = useMemo(() => patchBodyLines(file.patchPreview ?? ''), [file.patchPreview]);
  const language = useMemo(() => languageFromPath(file.path), [file.path]);
  const { dir, name } = splitPath(file.path);
  const hidden = showAll ? 0 : Math.max(0, lines.length - COLLAPSED_LINES);
  const shown = hidden > 0 ? lines.slice(0, COLLAPSED_LINES) : lines;

  return (
    <figure className={`act-patch${open ? '' : ' act-patch--closed'}`}>
      <figcaption className="act-patch__head">
        <button
          type="button"
          className="act-patch__toggle"
          aria-expanded={open}
          aria-label={open ? 'Hide changes' : 'Show changes'}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}
        </button>
        <span className="act-patch__icon" aria-hidden>
          <IconFile size={13} />
        </span>
        <button
          type="button"
          className="act-patch__name"
          title={onOpenFile ? `Open ${file.path}` : file.path}
          disabled={!onOpenFile}
          onClick={() => onOpenFile?.(file.path)}
        >
          {name}
        </button>
        {dir ? <span className="act-patch__dir">{dir}</span> : null}
        <span className="act-patch__spacer" />
        <span className="act-patch__stat act-patch__stat--add">+{file.additions}</span>
        <span className="act-patch__stat act-patch__stat--del">−{file.deletions}</span>
      </figcaption>
      {open ? (
        <>
          <pre className="act-patch__body" aria-label={`Changes in ${file.path}`}>
            {shown.map((line, i) => {
              if (line.kind === 'hunk') {
                if (i === 0) return null;
                return (
                  <div key={i} className="act-patch__line act-patch__line--hunk" aria-hidden>
                    <span className="act-patch__sign">⋯</span>
                  </div>
                );
              }
              const sign = line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' ';
              return (
                <div key={i} className={`act-patch__line act-patch__line--${line.kind}`}>
                  <span className="act-patch__no" aria-hidden>
                    {line.newNo ?? line.oldNo ?? ''}
                  </span>
                  <span className="act-patch__sign" aria-hidden>
                    {sign}
                  </span>
                  <LineCode text={line.text.slice(1)} language={language} />
                </div>
              );
            })}
          </pre>
          {lines.length > COLLAPSED_LINES ? (
            <button
              type="button"
              className="act-patch__more"
              onClick={() => setShowAll((value) => !value)}
            >
              {showAll ? 'Show less' : `Show ${hidden} more line${hidden === 1 ? '' : 's'}`}
            </button>
          ) : null}
        </>
      ) : null}
    </figure>
  );
}
