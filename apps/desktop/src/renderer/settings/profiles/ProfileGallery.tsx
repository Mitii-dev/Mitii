/** Provider gallery — list existing connections; create via primary CTA. */

import type { ProfileSettingsModel } from './useProfileSettingsModel.js';

export function ProfileGallery({ m }: { m: ProfileSettingsModel }) {
  const {
    profiles,
    selectedIds,
    saving,
    selectAllProfiles,
    props,
    deleteSelectedProfiles,
    activeProfileId,
    toggleSelected,
    startEdit,
    startCreate,
    note,
  } = m;

  const allSelected =
    profiles.length > 0 && selectedIds.size === profiles.length;
  const canDeleteSelected =
    selectedIds.size > 0 && selectedIds.size < profiles.length;
  const empty = profiles.length === 0;

  return (
    <div className="settings-panel profile-settings">
      <section className="settings-section profile-gallery-card">
        <header className="settings-section-header profile-gallery-card__head">
          <div>
            <h3>Your providers</h3>
            <p>
              {empty
                ? 'No providers yet. Add one to start chatting.'
                : `${profiles.length} connection${profiles.length === 1 ? '' : 's'}. Click a card to edit.`}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn--compact profile-gallery-card__add"
            disabled={saving}
            onClick={startCreate}
          >
            Add provider
          </button>
        </header>

        <div className="settings-section-body">
          {!empty ? (
            <div className="profile-gallery-toolbar">
              <label className="checkbox-row profile-gallery-toolbar__select">
                <input
                  type="checkbox"
                  checked={allSelected}
                  disabled={saving}
                  onChange={(e) => selectAllProfiles(e.target.checked)}
                />
                Select all
              </label>
              <button
                type="button"
                className="btn btn-ghost profile-gallery-toolbar__delete"
                disabled={!canDeleteSelected || saving || !props.engineBaseUrl}
                onClick={() => void deleteSelectedProfiles()}
                title={
                  selectedIds.size >= profiles.length
                    ? 'Keep at least one provider'
                    : selectedIds.size === 0
                      ? 'Select providers to delete'
                      : `Delete ${selectedIds.size} selected`
                }
              >
                {saving
                  ? 'Deleting…'
                  : selectedIds.size > 0
                    ? `Delete selected (${selectedIds.size})`
                    : 'Delete selected'}
              </button>
            </div>
          ) : null}

          {empty ? (
            <div className="profile-gallery-empty">
              <div className="profile-gallery-empty__mark" aria-hidden>
                +
              </div>
              <h4>Add your first provider</h4>
              <p>
                Connect OpenAI, Anthropic, Ollama, or any OpenAI-compatible
                endpoint. Takes about a minute.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={startCreate}
              >
                Add provider
              </button>
            </div>
          ) : (
            <div className="profile-gallery">
              {profiles.map((profile) => {
                const active = profile.id === activeProfileId;
                const selected = selectedIds.has(profile.id);
                const initial = (profile.name.trim()[0] || '?').toUpperCase();
                return (
                  <div
                    key={profile.id}
                    className={`profile-tile${active ? ' is-active' : ''}${
                      selected ? ' is-selected' : ''
                    }`}
                  >
                    <label
                      className="profile-tile__check"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={saving}
                        aria-label={`Select ${profile.name}`}
                        onChange={(e) =>
                          toggleSelected(profile.id, e.target.checked)
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="profile-tile__body"
                      onClick={() => void startEdit(profile)}
                    >
                      <span className="profile-tile__avatar" aria-hidden>
                        {initial}
                      </span>
                      <span className="profile-tile__name">{profile.name}</span>
                      <span className="profile-tile__meta">
                        {profile.provider.preset ||
                          profile.provider.type ||
                          'provider'}
                        {profile.provider.model
                          ? ` · ${profile.provider.model}`
                          : ''}
                      </span>
                      {active ? (
                        <span className="profile-tile__badge">Active</span>
                      ) : (
                        <span className="profile-tile__badge profile-tile__badge--edit">
                          Edit
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {note ? <p className="field-help">{note}</p> : null}
    </div>
  );
}
