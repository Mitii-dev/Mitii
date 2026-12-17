/** Source Control preferences — commit style and Code Review visibility. */

import { type DesktopSettings } from '../../../shared/settings.js';
import type { SettingsModel } from '../useSettingsPanelModel.js';
import { SettingsSection, Field } from '../fields.js';

export function ScmFeature({ m }: { m: SettingsModel }) {
  const { tab, draft, patch } = m;

  if (tab !== 'scm') return null;

  return (
    <>
      <p className="field-help">
        Changelog, PR summary, Code Review, and Commit message run from the Git
        pane; edit prompts under Recipes.
      </p>

      <SettingsSection
        title="Commit messages"
        description="Style used when generating commit messages from the Git pane."
      >
        <div className="field-grid">
          <Field id="commitStyle" label="Commit message style">
            <select
              id="commitStyle"
              value={draft.scm.commitMessageStyle}
              onChange={(e) =>
                patch({
                  scm: {
                    commitMessageStyle: e.target
                      .value as DesktopSettings['scm']['commitMessageStyle'],
                  },
                })
              }
            >
              <option value="conventional">Conventional</option>
              <option value="plain">Plain</option>
            </select>
          </Field>
        </div>
      </SettingsSection>

      <SettingsSection
        title="Code Review"
        description="LLM analysis of git changes from the working tree."
      >
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={draft.ui.features.codeReviewButton}
            onChange={(e) =>
              patch({
                ui: {
                  ...draft.ui,
                  features: { codeReviewButton: e.target.checked },
                },
              })
            }
          />
          Show Code Review button
        </label>
      </SettingsSection>
    </>
  );
}
