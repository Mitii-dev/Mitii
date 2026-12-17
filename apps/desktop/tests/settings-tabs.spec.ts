import { describe, expect, it } from 'vitest';

import {
  SETTINGS_TABS,
  normalizeSettingsTabId,
} from '../src/shared/settings.js';

describe('settings tabs', () => {
  it('orders tabs for an enterprise settings nav', () => {
    expect(SETTINGS_TABS.map((tab) => tab.id)).toEqual([
      'profiles',
      'context',
      'autocomplete',
      'scm',
      'index',
      'integrations',
      'locations',
      'debug',
    ]);
    expect(SETTINGS_TABS.map((tab) => tab.label)).toEqual([
      'Providers',
      'Context',
      'Autocomplete',
      'Source Control',
      'Index',
      'Integrations',
      'Locations',
      'Developer',
    ]);
  });

  it('maps legacy Storage/Workspaces/Features onto current tabs', () => {
    expect(normalizeSettingsTabId('storage')).toBe('locations');
    expect(normalizeSettingsTabId('workspaces')).toBe('locations');
    expect(normalizeSettingsTabId('locations')).toBe('locations');
    expect(normalizeSettingsTabId('features')).toBe('index');
    expect(normalizeSettingsTabId('autocomplete')).toBe('autocomplete');
    expect(normalizeSettingsTabId('scm')).toBe('scm');
    expect(normalizeSettingsTabId('index')).toBe('index');
    expect(normalizeSettingsTabId('integrations')).toBe('integrations');
    expect(normalizeSettingsTabId('profiles')).toBe('profiles');
    expect(normalizeSettingsTabId('nope')).toBe('profiles');
    expect(normalizeSettingsTabId(undefined)).toBe('profiles');
  });
});
