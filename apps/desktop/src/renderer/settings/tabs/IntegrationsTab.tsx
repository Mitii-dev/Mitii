/** Integrations — external services (web search today). */

import type { SettingsModel } from '../useSettingsPanelModel.js';
import { SearchFeature } from '../features/SearchFeature.js';

export function IntegrationsTab({ m }: { m: SettingsModel }) {
  if (m.tab !== 'integrations') return null;
  return (
    <div className="settings-panel">
      <SearchFeature m={m} />
    </div>
  );
}
