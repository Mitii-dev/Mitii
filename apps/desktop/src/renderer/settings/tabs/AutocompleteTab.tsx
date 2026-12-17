/** Autocomplete settings — inline completion / FIM (locked until Desktop ships it). */

import type { SettingsModel } from '../useSettingsPanelModel.js';
import { AutocompleteFeature } from '../features/AutocompleteFeature.js';

export function AutocompleteTab({ m }: { m: SettingsModel }) {
  if (m.tab !== 'autocomplete') return null;
  return (
    <div className="settings-panel">
      <AutocompleteFeature m={m} />
    </div>
  );
}
