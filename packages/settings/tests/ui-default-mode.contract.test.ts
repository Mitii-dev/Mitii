import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MITII_SETTINGS,
  SETTINGS_CATALOG,
} from '../src/index.js';

describe('mitii.ui.defaultMode (G7)', () => {
  it('catalog entry is ask|plan|agent with default ask', () => {
    const entry = SETTINGS_CATALOG['mitii.ui.defaultMode'];
    expect(entry).toBeDefined();
    expect(entry?.type).toBe('string');
    expect(entry?.enum).toEqual(['ask', 'plan', 'agent']);
    expect(entry?.default).toBe('ask');
  });

  it('default settings nest ui.defaultMode', () => {
    expect(DEFAULT_MITII_SETTINGS.ui.defaultMode).toBe('ask');
  });
});
