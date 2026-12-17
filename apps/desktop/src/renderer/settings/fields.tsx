/** Shared settings layout primitives. */

import { useId, useState, type ReactNode } from 'react';

export function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="settings-section">
      <header className="settings-section-header">
        <h3>{title}</h3>
        {description ? <p>{description}</p> : null}
      </header>
      <div className="settings-section-body">{children}</div>
    </section>
  );
}

/**
 * Collapsed-by-default Advanced block. Keeps path-heavy / rarely changed
 * controls out of the primary settings surface.
 */
export function AdvancedDisclosure({
  title = 'Advanced',
  summary,
  children,
  defaultOpen = false,
}: {
  title?: string;
  summary?: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`settings-advanced${open ? ' is-open' : ''}`}>
      <button
        type="button"
        className="settings-advanced__toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="settings-advanced__chevron" aria-hidden>
          {open ? '▾' : '▸'}
        </span>
        <span className="settings-advanced__title">{title}</span>
        {summary ? (
          <span className="settings-advanced__summary">{summary}</span>
        ) : null}
      </button>
      {open ? (
        <div id={panelId} className="settings-advanced__body">
          {children}
        </div>
      ) : null}
    </div>
  );
}

export function Field({
  id,
  label,
  hint,
  full,
  children,
}: {
  id?: string;
  label: string;
  hint?: string;
  full?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`field${full ? ' full' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint ? <p className="field-help">{hint}</p> : null}
    </div>
  );
}
