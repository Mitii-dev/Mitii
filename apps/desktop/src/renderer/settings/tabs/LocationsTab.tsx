/** Locations: active workspace + maintenance; storage paths under Advanced. */

import { getDesktopBridge } from '../../api.js';
import {
  AdvancedDisclosure,
  Field,
  SettingsSection,
} from '../fields.js';
import type { SettingsModel } from '../useSettingsPanelModel.js';
import { StoragePathsPanel } from './locations/StoragePathsPanel.js';

export function LocationsTab({ m }: { m: SettingsModel }) {
  const {
    tab,
    props,
    draft,
    patch,
    storageBusy,
    setStorageBusy,
    setStorageNote,
    refreshStorage,
    storageNote,
  } = m;

  if (tab !== 'locations') return null;

  return (
    <div className="settings-panel">
      <SettingsSection
        title="Workspace"
        description="The folder Mitii is connected to for this window."
      >
        <div className="field-grid">
          <Field id="wsPath" label="Active workspace" full>
            <input
              id="wsPath"
              value={props.workspaceRoot}
              readOnly
              className="mono-input"
            />
          </Field>
          {props.onPickWorkspace ? (
            <div className="settings-inline-actions">
              <button
                type="button"
                className="btn btn-primary btn--compact"
                onClick={props.onPickWorkspace}
              >
                Open folder…
              </button>
            </div>
          ) : null}
        </div>
      </SettingsSection>

      <SettingsSection
        title="Maintenance"
        description="Clears rebuildable project data for this workspace. Chat history, profiles, skills, and rules stay."
      >
        <div className="settings-inline-actions">
          <button
            type="button"
            className="btn btn-danger btn--compact"
            disabled={storageBusy || !props.workspaceRoot}
            onClick={() => {
              const bridge = getDesktopBridge();
              if (!bridge?.clearWorkspaceCache) return;
              const ok = window.confirm(
                'Delete cache, logs, memory, and index for this workspace?\n\nChat history and profiles are kept. Settings reset to defaults.',
              );
              if (!ok) return;
              setStorageBusy(true);
              setStorageNote(null);
              void bridge
                .clearWorkspaceCache()
                .then(async (result) => {
                  if (!result.ok) {
                    setStorageNote(result.reason ?? 'clear_failed');
                    return;
                  }
                  const count = result.removed?.length ?? 0;
                  setStorageNote(
                    count > 0
                      ? `Cleared ${count} cache item${count === 1 ? '' : 's'}.`
                      : 'Nothing cached to clear.',
                  );
                  await refreshStorage();
                  props.onWorkspaceCacheCleared?.();
                })
                .finally(() => setStorageBusy(false));
            }}
          >
            Delete cache & logs…
          </button>
        </div>
        {storageNote ? (
          <p className="field-help storage-note">{storageNote}</p>
        ) : null}
      </SettingsSection>

      <AdvancedDisclosure
        title="Advanced"
        summary="Storage paths, overrides, and logs"
      >
        <SettingsSection
          title="Path override"
          description="Optional absolute root used instead of the active workspace folder."
        >
          <div className="field-grid">
            <Field
              id="rootOverride"
              label="Root path override"
              full
              hint="Empty = use active workspace root"
            >
              <input
                id="rootOverride"
                value={draft.workspace.rootPathOverride}
                onChange={(e) =>
                  patch({
                    workspace: {
                      ...draft.workspace,
                      rootPathOverride: e.target.value,
                    },
                  })
                }
              />
            </Field>
          </div>
        </SettingsSection>

        <SettingsSection
          title="Storage paths"
          description="Where Mitii keeps root storage, app data, project data, and logs."
        >
          <StoragePathsPanel m={m} />
        </SettingsSection>
      </AdvancedDisclosure>
    </div>
  );
}
