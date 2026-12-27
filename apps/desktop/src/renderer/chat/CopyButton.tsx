import { useState } from 'react';

import { IconCheck, IconCopy } from '../shell/ActivityIcons.js';

/** Icon-only copy control; label feeds the tooltip and accessible name. */
export function CopyButton({
  text,
  label = 'Copy',
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const name = copied ? 'Copied' : label === 'Copy' ? 'Copy' : `Copy ${label.toLowerCase()}`;
  return (
    <button
      type="button"
      className={['md-copy-button', copied ? 'is-copied' : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
      title={name}
      aria-label={name}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1400);
        });
      }}
    >
      {copied ? <IconCheck size={14} /> : <IconCopy size={14} />}
    </button>
  );
}
