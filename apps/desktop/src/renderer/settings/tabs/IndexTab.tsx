/** Index settings — semantic / workspace indexing only. */

import type { SettingsModel } from '../useSettingsPanelModel.js';
import { IndexFeature } from '../features/IndexFeature.js';

export function IndexTab({ m }: { m: SettingsModel }) {
  if (m.tab !== 'index') return null;
  return (
    <div className="settings-panel">
      <IndexFeature m={m} />
    </div>
  );
}
