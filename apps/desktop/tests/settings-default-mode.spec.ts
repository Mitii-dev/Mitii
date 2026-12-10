import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DESKTOP_SETTINGS,
  settingsToMitiiConfigFile,
} from '../src/shared/settings.js';

describe('desktop ui.defaultMode (G7)', () => {
  it('projects plan defaultMode into .mitii/config.json', () => {
    const settings = {
      ...DEFAULT_DESKTOP_SETTINGS,
      ui: {
        ...DEFAULT_DESKTOP_SETTINGS.ui,
        defaultMode: 'plan' as const,
      },
    };
    const file = settingsToMitiiConfigFile(settings);
    expect(file.defaultMode).toBe('plan');
  });

  it('defaults ask when unset', () => {
    const file = settingsToMitiiConfigFile(DEFAULT_DESKTOP_SETTINGS);
    expect(file.defaultMode).toBe('ask');
  });
});
