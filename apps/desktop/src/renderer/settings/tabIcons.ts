/** Settings tab icon registry. */

import { type SettingsTabId } from '../../shared/settings.js';
import {
  IconWorkspace,
  IconProvider,
  IconContext,
  IconDeveloper,
  IconGlobe,
  IconSearch,
  IconAutocomplete,
  IconGit,
} from '../shell/ActivityIcons.js';

export const SETTINGS_TAB_ICONS: Record<
  SettingsTabId,
  (props: { size?: number }) => JSX.Element
> = {
  profiles: IconProvider,
  context: IconContext,
  autocomplete: IconAutocomplete,
  scm: IconGit,
  index: IconSearch,
  integrations: IconGlobe,
  locations: IconWorkspace,
  debug: IconDeveloper,
};
