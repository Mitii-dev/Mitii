/** Settings page layout. */

import type { SettingsModel } from './useSettingsPanelModel.js';
import { ProfilesTab } from './tabs/ProfilesTab.js';
import { ContextTab } from './tabs/ContextTab.js';
import { AutocompleteTab } from './tabs/AutocompleteTab.js';
import { ScmTab } from './tabs/ScmTab.js';
import { IndexTab } from './tabs/IndexTab.js';
import { IntegrationsTab } from './tabs/IntegrationsTab.js';
import { LocationsTab } from './tabs/LocationsTab.js';
import { DebugTab } from './tabs/DebugTab.js';
import { SettingsFooter } from './tabs/SettingsFooter.js';
import { SettingsNav } from './SettingsNav.js';

export function SettingsView({ m }: { m: SettingsModel }) {
  const { props, page } = m;

  return (
    <div
      className={`settings-view${props.hideSideNav ? ' settings-view--rail' : ''}`}
    >
      <SettingsNav m={m} />

      <div className="settings-main">
        <header className="settings-page-header">
          <h1>{page.title}</h1>
          <p>{page.description}</p>
        </header>

        <div className="settings-main__body">
          <ProfilesTab m={m} />
          <ContextTab m={m} />
          <AutocompleteTab m={m} />
          <ScmTab m={m} />
          <IndexTab m={m} />
          <IntegrationsTab m={m} />
          <LocationsTab m={m} />
          <DebugTab m={m} />
        </div>

        <SettingsFooter m={m} />
      </div>
    </div>
  );
}
