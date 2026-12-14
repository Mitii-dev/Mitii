/**
 * Application icon resolution and dock registration.
 *
 * Icons live in `apps/desktop/assets/icons` (sibling of `dist`). The window
 * icon covers Windows/Linux; macOS needs the dock icon set explicitly when the
 * app runs unpackaged (otherwise the default Electron icon shows).
 */

import { app, nativeImage } from 'electron';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export type IconPlatform = NodeJS.Platform;

/** Absolute icon path for a platform, relative to the compiled `dist` root. */
export function resolveAppIconPath(
  distRoot: string,
  platform: IconPlatform = process.platform,
): string {
  const file = platform === 'win32' ? 'icon.ico' : 'icon.png';
  return join(distRoot, '..', 'assets', 'icons', file);
}

/** Icon path when the file exists, otherwise undefined (never throws). */
export function existingAppIconPath(
  distRoot: string,
  platform: IconPlatform = process.platform,
): string | undefined {
  const path = resolveAppIconPath(distRoot, platform);
  return existsSync(path) ? path : undefined;
}

/** Set the macOS dock icon (no-op elsewhere or when the asset is missing). */
export function applyDockIcon(distRoot: string): void {
  if (process.platform !== 'darwin' || !app.dock) return;
  const path = existingAppIconPath(distRoot, 'darwin');
  if (!path) return;
  const image = nativeImage.createFromPath(path);
  if (!image.isEmpty()) app.dock.setIcon(image);
}
