/**
 * Workspace index status — top-bar chip + sleek popover.
 */

import { useEffect, useRef, useState } from 'react';

export type DesktopIndexSnapshot = {
  indexed: boolean;
  fileCount: number;
  truncated: boolean;
  lastIndexedAt?: string;
  message: string;
  embeddingError?: string;
  lexicalReady?: boolean;
  embeddingPhase?: string;
  health?: {
    overall: string;
    pipelines: {
      codeIndex: { status: string; reason?: string };
      textFts: { status: string; reason?: string };
      embeddings: { status: string; reason?: string; profileId?: string };
      graph: { status: string };
      map: { status: string };
      treeSitter: { status: string };
    };
    native: { sqlite: string; lancedb: string; onnx: string };
  };
};

export type IndexChipTone =
  | 'idle'
  | 'indexing'
  | 'embedding'
  | 'ready'
  | 'warn';

function isBenignEmbeddingNotice(error: string | undefined): boolean {
  if (!error) return true;
  return (
    error === 'Semantic index is disabled or not configured.' ||
    error === 'Semantic index is disabled.' ||
    error === 'Embeddings syncing in background.'
  );
}

export function resolveIndexTone(
  index: DesktopIndexSnapshot | null,
  indexing: boolean,
  embeddingBackground?: boolean,
): IndexChipTone {
  if (indexing && embeddingBackground) return 'embedding';
  if (indexing) return 'indexing';
  if (!index) return 'idle';
  const realEmbeddingError =
    index.embeddingError && !isBenignEmbeddingNotice(index.embeddingError)
      ? index.embeddingError
      : undefined;
  if (realEmbeddingError && !index.lexicalReady) return 'warn';
  if (index.embeddingPhase === 'running' || index.embeddingPhase === 'pending') {
    return 'embedding';
  }
  if (realEmbeddingError) return 'warn';
  if (!index.indexed || index.fileCount <= 0) return 'idle';
  if (index.truncated) return 'warn';
  return 'ready';
}

function toneLabel(tone: IndexChipTone): string {
  if (tone === 'indexing') return 'Indexing';
  if (tone === 'embedding') return 'Embeddings';
  if (tone === 'warn') return 'Needs attention';
  if (tone === 'ready') return 'Ready';
  return 'Not indexed';
}

/** Rough wall-time for the embedding pass (MiniLM vs HTTP). */
export function estimateEmbeddingMinutes(
  fileCount: number,
  source?: string,
): number {
  const n = Math.max(0, fileCount);
  const filesPerSec =
    source === 'ollama' || source === 'openai-compatible' ? 12 : 45;
  return Math.max(1, Math.ceil(n / filesPerSec / 60));
}

function formatIndexedAt(iso: string | undefined): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return null;
  }
}

function parseStreamLine(line: string): { time?: string; text: string } {
  const m = line.match(/^(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)\s+(.+)$/i);
  if (m) return { time: m[1], text: m[2]! };
  return { text: line };
}

function statusTone(status: string): 'ok' | 'warn' | 'idle' | 'run' {
  const s = status.toLowerCase();
  if (s === 'ready' || s === 'ok' || s === 'native' || s === 'pass') return 'ok';
  if (s === 'running' || s === 'pending' || s === 'syncing') return 'run';
  if (s === 'error' || s === 'failed' || s === 'warn' || s === 'warning') {
    return 'warn';
  }
  return 'idle';
}

function IndexGlyph({ tone }: { tone: IndexChipTone }) {
  if (tone === 'indexing' || tone === 'embedding') {
    return (
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
        <circle
          cx="8"
          cy="8"
          r="5.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="8 18"
          className="index-status__spin"
        />
        <circle
          cx="8"
          cy="8"
          r="2"
          fill="currentColor"
          opacity={tone === 'embedding' ? 0.55 : 0.85}
        />
      </svg>
    );
  }
  if (tone === 'ready') {
    return (
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
        <path
          fill="currentColor"
          d="M2.5 4.2c0-.7.6-1.2 1.3-1.2h8.4c.7 0 1.3.5 1.3 1.2v1.1H2.5V4.2Zm0 2.6h11v1.6c0 .7-.6 1.2-1.3 1.2H3.8c-.7 0-1.3-.5-1.3-1.2V6.8Zm0 4.1h11v.9c0 .7-.6 1.2-1.3 1.2H3.8c-.7 0-1.3-.5-1.3-1.2v-.9Z"
        />
        <path
          fill="none"
          stroke="var(--mitii-panel)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M5.2 8.4 7 10.1l3.8-3.8"
        />
      </svg>
    );
  }
  if (tone === 'warn') {
    return (
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
        <path
          fill="currentColor"
          d="M2.5 4.2c0-.7.6-1.2 1.3-1.2h8.4c.7 0 1.3.5 1.3 1.2v7.6c0 .7-.6 1.2-1.3 1.2H3.8c-.7 0-1.3-.5-1.3-1.2V4.2Z"
          opacity="0.35"
        />
        <path
          fill="currentColor"
          d="M8 3.2 13.2 12H2.8L8 3.2Zm0 2.4-.1 3.2h.2L8 5.6Zm0 4.2c.4 0 .7.3.7.7s-.3.7-.7.7-.7-.3-.7-.7.3-.7.7-.7Z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        d="M3.2 4.4c0-.7.6-1.2 1.3-1.2h7c.7 0 1.3.5 1.3 1.2v7.2c0 .7-.6 1.2-1.3 1.2h-7c-.7 0-1.3-.5-1.3-1.2V4.4Z"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        d="M3.2 6.6h9.6M3.2 9.4h9.6"
      />
    </svg>
  );
}

function PipelineRow({
  label,
  status,
  detail,
}: {
  label: string;
  status: string;
  detail?: string;
}) {
  const tone = statusTone(status);
  return (
    <div className="index-status__pipe">
      <span className={`index-status__dot index-status__dot--${tone}`} />
      <span className="index-status__pipe-label">{label}</span>
      <span className="index-status__pipe-status">{status}</span>
      {detail ? (
        <span className="index-status__pipe-detail" title={detail}>
          {detail}
        </span>
      ) : null}
    </div>
  );
}

interface IndexStatusChipProps {
  index: DesktopIndexSnapshot | null;
  indexing?: boolean;
  progressPercent?: number | null;
  streamLines?: string[];
  workspaceLabel?: string;
  reindexing?: boolean;
  embeddingBackground?: boolean;
  /** Embedding source for ETA copy (bundled / ollama / openai-compatible). */
  embeddingSource?: string;
  onReindex: (opts?: { force?: boolean }) => void;
  onPause?: () => void;
  onOpenSettings?: () => void;
}

export function IndexStatusChip(props: IndexStatusChipProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const indexing = Boolean(props.indexing);
  const embeddingBg = Boolean(props.embeddingBackground);
  const tone = resolveIndexTone(props.index, indexing, embeddingBg);
  const label = toneLabel(tone);
  const stream = props.streamLines ?? [];
  const indexedAt = formatIndexedAt(props.index?.lastIndexedAt);
  const fileCount = props.index?.fileCount ?? 0;
  const eta =
    tone === 'embedding' && props.index
      ? estimateEmbeddingMinutes(props.index.fileCount, props.embeddingSource)
      : null;

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !streamRef.current) return;
    streamRef.current.scrollTop = streamRef.current.scrollHeight;
  }, [open, stream, props.progressPercent]);

  const wasIndexingRef = useRef(false);
  useEffect(() => {
    if (indexing && !wasIndexingRef.current) setOpen(true);
    wasIndexingRef.current = indexing;
  }, [indexing]);

  const busy = indexing || props.reindexing;
  const health = props.index?.health;

  return (
    <div
      className={`status-icons index-status${open ? ' is-open' : ''}`}
      ref={wrapRef}
    >
      <button
        type="button"
        className={`status-icon status-icon--${tone}`}
        aria-label={`${label}${props.workspaceLabel ? ` · ${props.workspaceLabel}` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={label}
        onClick={() => setOpen((v) => !v)}
      >
        <IndexGlyph tone={tone} />
        {busy &&
        props.progressPercent != null &&
        props.progressPercent >= 0 ? (
          <span className="status-icon__ring" aria-hidden>
            <span
              style={{
                ['--index-p' as string]: `${Math.min(100, props.progressPercent)}%`,
              }}
            />
          </span>
        ) : null}
        {tone === 'embedding' ? (
          <span className="status-icon__pulse" aria-hidden />
        ) : null}
      </button>

      {open ? (
        <div className="index-status__panel" role="dialog" aria-label="Index">
          <header className="index-status__head">
            <div className="index-status__head-main">
              <div className="index-status__title-row">
                <span
                  className={`index-status__badge index-status__badge--${tone}`}
                >
                  <span className="index-status__badge-dot" />
                  {label}
                </span>
              </div>
              {props.workspaceLabel ? (
                <h2 className="index-status__repo">{props.workspaceLabel}</h2>
              ) : (
                <h2 className="index-status__repo">Workspace index</h2>
              )}
              <p className="index-status__subtitle">
                {fileCount > 0
                  ? `${fileCount.toLocaleString()} files indexed`
                  : 'No files indexed yet'}
                {props.index?.lexicalReady || tone === 'embedding'
                  ? ' · Search ready'
                  : ''}
                {indexedAt ? ` · ${indexedAt}` : ''}
              </p>
            </div>
          </header>

          <div className="index-status__actions">
            {indexing && props.onPause ? (
              <button
                type="button"
                className="btn btn-ghost btn--sm"
                onClick={() => props.onPause?.()}
              >
                Pause
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost btn--sm"
              disabled={busy}
              title="Refresh only what changed"
              onClick={() => props.onReindex({ force: false })}
            >
              {busy ? 'Working…' : 'Refresh'}
            </button>
            <button
              type="button"
              className="btn btn-primary btn--sm"
              disabled={busy}
              title="Full rebuild of the workspace index"
              onClick={() => props.onReindex({ force: true })}
            >
              Rebuild
            </button>
          </div>

          {busy &&
          props.progressPercent != null &&
          props.progressPercent >= 0 ? (
            <div className="index-status__progress" aria-hidden>
              <div className="index-status__progress-track">
                <span
                  className={`index-status__progress-fill index-status__progress-fill--${tone}`}
                  style={{
                    width: `${Math.min(100, props.progressPercent)}%`,
                  }}
                />
              </div>
              <span className="index-status__progress-pct">
                {Math.round(props.progressPercent)}%
                {eta != null ? ` · ~${eta}m` : ''}
              </span>
            </div>
          ) : busy ? (
            <div className="index-status__progress index-status__progress--indeterminate">
              <div className="index-status__progress-track">
                <span
                  className={`index-status__progress-fill index-status__progress-fill--${tone}`}
                />
              </div>
              <span className="index-status__progress-pct">Working</span>
            </div>
          ) : null}

          {props.index?.truncated ||
          (props.index?.embeddingError &&
            !isBenignEmbeddingNotice(props.index.embeddingError)) ? (
            <div className="index-status__alert" role="status">
              {props.index.truncated ? <span>Index truncated</span> : null}
              {props.index.embeddingError &&
              !isBenignEmbeddingNotice(props.index.embeddingError) ? (
                <span>{props.index.embeddingError}</span>
              ) : null}
            </div>
          ) : null}

          {health ? (
            <section className="index-status__section" aria-label="Pipelines">
              <div className="index-status__section-head">
                <span className="index-status__section-title">Pipelines</span>
                <span
                  className={`index-status__overall index-status__overall--${statusTone(health.overall)}`}
                >
                  {health.overall}
                </span>
              </div>
              <div className="index-status__pipes">
                <PipelineRow
                  label="Code"
                  status={health.pipelines.codeIndex.status}
                />
                <PipelineRow
                  label="FTS"
                  status={health.pipelines.textFts.status}
                />
                <PipelineRow
                  label="Embeddings"
                  status={health.pipelines.embeddings.status}
                  detail={health.pipelines.embeddings.reason}
                />
                <PipelineRow
                  label="Graph"
                  status={health.pipelines.graph.status}
                />
                <PipelineRow label="Map" status={health.pipelines.map.status} />
                <PipelineRow
                  label="Tree-sitter"
                  status={health.pipelines.treeSitter.status}
                />
              </div>
              <div className="index-status__native">
                <span>sqlite {health.native.sqlite}</span>
                <span>lancedb {health.native.lancedb}</span>
                <span>onnx {health.native.onnx}</span>
              </div>
            </section>
          ) : null}

          <section className="index-status__section" aria-label="Activity">
            <div className="index-status__section-head">
              <span className="index-status__section-title">Activity</span>
            </div>
            <div className="index-status__stream" ref={streamRef}>
              {stream.length === 0 ? (
                <div className="index-status__stream-empty">
                  {busy
                    ? 'Waiting for updates…'
                    : 'Refresh updates what changed. Rebuild forces a full reindex.'}
                </div>
              ) : (
                stream.map((line, i) => {
                  const parsed = parseStreamLine(line);
                  return (
                    <div
                      key={`${i}-${line.slice(0, 24)}`}
                      className="index-status__line"
                    >
                      {parsed.time ? (
                        <time className="index-status__line-time">
                          {parsed.time}
                        </time>
                      ) : null}
                      <span className="index-status__line-text">
                        {parsed.text}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {props.onOpenSettings ? (
            <footer className="index-status__foot">
              <button
                type="button"
                className="btn btn-ghost btn--sm index-status__settings"
                onClick={() => {
                  setOpen(false);
                  props.onOpenSettings?.();
                }}
              >
                Index settings
              </button>
            </footer>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
