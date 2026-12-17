/** Context tab: Sources, Memory, and Checkpoints as separate panes. */

import { useMemo, useState } from 'react';
import { MemoryPanel, CheckpointPanel } from '@mitii/ui-react';
import {
  addMemory,
  deleteMemory,
  clearMemories,
  restoreCheckpoint,
  deleteCheckpoint,
  clearCheckpoints,
} from '../../api.js';
import type { SettingsModel } from '../useSettingsPanelModel.js';
import { SettingsSection } from '../fields.js';
import { MemoryAnalyticsBars } from '../MemoryAnalyticsBars.js';
import { buildMemoryAnalytics } from '../memoryAnalytics.js';

type ContextPane = 'sources' | 'memory' | 'checkpoints';

const PANES: ReadonlyArray<{ id: ContextPane; label: string }> = [
  { id: 'sources', label: 'Sources' },
  { id: 'memory', label: 'Memory' },
  { id: 'checkpoints', label: 'Checkpoints' },
];

const SOURCE_TOGGLES = [
  ['repoMap', 'Repository map'],
  ['diagnostics', 'Diagnostics'],
  ['gitDiff', 'Git diff'],
  ['editor', 'Active editor'],
  ['openTabs', 'Open tabs'],
] as const;

export function ContextTab({ m }: { m: SettingsModel }) {
  const {
    tab,
    draft,
    patch,
    contextNote,
    props,
    memories,
    contextBusy,
    setContextBusy,
    setContextNote,
    setMemories,
    checkpoints,
    setCheckpoints,
  } = m;

  const [pane, setPane] = useState<ContextPane>('sources');
  const memoryEnabled = Boolean(draft.ui.contextToggles.memory);
  const analytics = useMemo(
    () => buildMemoryAnalytics(memories),
    [memories],
  );

  if (tab !== 'context') return null;

  return (
    <div className="settings-panel">
      <nav className="features-tabs" aria-label="Context sections">
        {PANES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`features-tab${pane === item.id ? ' is-active' : ''}`}
            aria-current={pane === item.id ? 'page' : undefined}
            onClick={() => setPane(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {pane === 'sources' ? (
        <SettingsSection
          title="Sources"
          description="Choose what evidence is attached to each turn. Memory is controlled on the Memory page."
        >
          {SOURCE_TOGGLES.map(([key, label]) => (
            <label key={key} className="checkbox-row">
              <input
                type="checkbox"
                checked={draft.ui.contextToggles[key]}
                onChange={(e) =>
                  patch({
                    ui: {
                      ...draft.ui,
                      contextToggles: {
                        ...draft.ui.contextToggles,
                        [key]: e.target.checked,
                      },
                    },
                  })
                }
              />
              {label}
            </label>
          ))}
        </SettingsSection>
      ) : null}

      {pane === 'memory' ? (
        <SettingsSection
          title="Memory"
          description="Durable preferences for this workspace. Save settings to apply the enable toggle to new runs."
        >
          <label className="checkbox-row memory-enable-row">
            <input
              type="checkbox"
              checked={memoryEnabled}
              onChange={(e) =>
                patch({
                  ui: {
                    ...draft.ui,
                    contextToggles: {
                      ...draft.ui.contextToggles,
                      memory: e.target.checked,
                    },
                  },
                })
              }
            />
            Enable memory for this workspace
          </label>

          {!memoryEnabled ? (
            <p className="field-help">
              Turn on memory to store observations and see usage analytics.
            </p>
          ) : (
            <>
              <MemoryAnalyticsBars bars={analytics} />
              {contextNote ? (
                <p className="field-help">{contextNote}</p>
              ) : null}
              {!props.engineBaseUrl ? (
                <p className="field-help">
                  Engine is offline — memory needs a running engine.
                </p>
              ) : (
                <MemoryPanel
                  className="context-side-panel context-side-panel--full"
                  memories={memories}
                  busy={contextBusy}
                  onAdd={async (text) => {
                    if (!props.engineBaseUrl) return;
                    setContextBusy(true);
                    setContextNote(null);
                    try {
                      setMemories(
                        await addMemory({
                          baseUrl: props.engineBaseUrl,
                          token: props.authToken,
                          text,
                        }),
                      );
                    } catch (err) {
                      setContextNote(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setContextBusy(false);
                    }
                  }}
                  onDelete={async (id) => {
                    if (!props.engineBaseUrl) return;
                    setContextBusy(true);
                    setContextNote(null);
                    try {
                      setMemories(
                        await deleteMemory({
                          baseUrl: props.engineBaseUrl,
                          token: props.authToken,
                          id,
                        }),
                      );
                    } catch (err) {
                      setContextNote(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setContextBusy(false);
                    }
                  }}
                  onClear={async () => {
                    if (!props.engineBaseUrl) return;
                    setContextBusy(true);
                    setContextNote(null);
                    try {
                      await clearMemories({
                        baseUrl: props.engineBaseUrl,
                        token: props.authToken,
                      });
                      setMemories([]);
                    } catch (err) {
                      setContextNote(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setContextBusy(false);
                    }
                  }}
                />
              )}
            </>
          )}
        </SettingsSection>
      ) : null}

      {pane === 'checkpoints' ? (
        <SettingsSection
          title="Checkpoints"
          description="Labels after successful runs. Restore, delete, or clear them here."
        >
          {contextNote ? (
            <p className="field-help">{contextNote}</p>
          ) : null}
          {!props.engineBaseUrl ? (
            <p className="field-help">
              Engine is offline — checkpoints need a running engine.
            </p>
          ) : (
            <CheckpointPanel
              className="context-side-panel context-side-panel--full"
              emptyText="No checkpoints yet. Labels appear after successful agent runs."
              checkpoints={checkpoints}
              busy={contextBusy}
              onRestore={async (id) => {
                if (!props.engineBaseUrl) return;
                setContextBusy(true);
                try {
                  const result = await restoreCheckpoint({
                    baseUrl: props.engineBaseUrl,
                    token: props.authToken,
                    id,
                  });
                  setContextNote(result.message);
                } catch (err) {
                  setContextNote(
                    err instanceof Error ? err.message : String(err),
                  );
                } finally {
                  setContextBusy(false);
                }
              }}
              onDelete={async (id) => {
                if (!props.engineBaseUrl) return;
                setContextBusy(true);
                setContextNote(null);
                try {
                  setCheckpoints(
                    await deleteCheckpoint({
                      baseUrl: props.engineBaseUrl,
                      token: props.authToken,
                      id,
                    }),
                  );
                } catch (err) {
                  setContextNote(
                    err instanceof Error ? err.message : String(err),
                  );
                } finally {
                  setContextBusy(false);
                }
              }}
              onClear={async () => {
                if (!props.engineBaseUrl) return;
                setContextBusy(true);
                setContextNote(null);
                try {
                  await clearCheckpoints({
                    baseUrl: props.engineBaseUrl,
                    token: props.authToken,
                  });
                  setCheckpoints([]);
                } catch (err) {
                  setContextNote(
                    err instanceof Error ? err.message : String(err),
                  );
                } finally {
                  setContextBusy(false);
                }
              }}
            />
          )}
        </SettingsSection>
      ) : null}
    </div>
  );
}
