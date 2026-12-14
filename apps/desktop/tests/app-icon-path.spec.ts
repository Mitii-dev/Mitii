import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ app: {}, nativeImage: {} }));

import { resolveAppIconPath } from '../src/main/app-icon.js';

const distRoot = join(__dirname, '..', 'dist');

describe('resolveAppIconPath', () => {
  it('uses the .ico on Windows and .png elsewhere', () => {
    expect(resolveAppIconPath(distRoot, 'win32').endsWith('icon.ico')).toBe(true);
    expect(resolveAppIconPath(distRoot, 'darwin').endsWith('icon.png')).toBe(true);
    expect(resolveAppIconPath(distRoot, 'linux').endsWith('icon.png')).toBe(true);
  });

  it('points at shipped icon assets next to dist', () => {
    for (const platform of ['win32', 'darwin'] as const) {
      expect(existsSync(resolveAppIconPath(distRoot, platform))).toBe(true);
    }
    expect(existsSync(join(distRoot, '..', 'assets', 'icons', 'icon.icns'))).toBe(true);
  });
});
