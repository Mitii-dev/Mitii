/** Source Control settings — rare SCM preferences only. */

import type { SettingsModel } from '../useSettingsPanelModel.js';
import { ScmFeature } from '../features/ScmFeature.js';

export function ScmTab({ m }: { m: SettingsModel }) {
  if (m.tab !== 'scm') return null;
  return (
    <div className="settings-panel">
      <ScmFeature m={m} />
    </div>
  );
}
