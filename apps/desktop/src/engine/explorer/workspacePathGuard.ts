/**
 * Keep every explorer FS path inside the workspace, including through symlinks.
 * The workspace `.mitii` sidecar may live outside the repo; other outside
 * symlinks stay blocked. Root realpath is cached; missing targets check an
 * existing ancestor instead.
 */

import { realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';

const rootRealCache = new Map<string, string>();

function isInside(root: string, target: string): boolean {
  if (target === root) return true;
  const prefix = root.endsWith(sep) ? root : root + sep;
  return target.startsWith(prefix);
}

/** Resolve and cache the workspace root (follows the root symlink once). */
export function resolveWorkspaceRoot(workspaceRoot: string): string {
  const key = resolve(workspaceRoot);
  const hit = rootRealCache.get(key);
  if (hit) return hit;
  let real = key;
  try {
    real = realpathSync(key);
  } catch {
    /* root may not exist yet in tests */
  }
  rootRealCache.set(key, real);
  return real;
}

/** Drop cached roots (tests / workspace switch). */
export function clearWorkspaceRootCache(): void {
  rootRealCache.clear();
}

/** Real path of `<workspace>/.mitii` when that sidecar exists. */
export function resolveWorkspaceMitiiSidecar(
  workspaceRoot: string,
): string | null {
  const root = resolveWorkspaceRoot(workspaceRoot);
  try {
    return realpathSync(join(root, '.mitii'));
  } catch {
    return null;
  }
}

function isAllowedRealPath(root: string, real: string): boolean {
  if (isInside(root, real)) return true;
  const sidecar = resolveWorkspaceMitiiSidecar(root);
  return Boolean(sidecar && isInside(sidecar, real));
}

/**
 * Map an absolute explorer path back to a workspace-relative path.
 * Sidecar files keep the `.mitii/...` prefix even when `.mitii` is a symlink.
 */
export function toWorkspaceRelativePath(
  workspaceRoot: string,
  abs: string,
): string {
  const root = resolveWorkspaceRoot(workspaceRoot);
  const target = resolve(abs);
  let real = target;
  try {
    real = realpathSync(target);
  } catch {
    /* missing targets keep the lexical path */
  }
  if (real === root || isInside(root, real)) {
    return relative(root, real).split(sep).join('/') || basename(real);
  }
  const sidecar = resolveWorkspaceMitiiSidecar(root);
  if (sidecar && (real === sidecar || isInside(sidecar, real))) {
    const rest = relative(sidecar, real).split(sep).join('/');
    return rest ? `.mitii/${rest}` : '.mitii';
  }
  return relative(root, target).split(sep).join('/') || basename(target);
}

/**
 * Resolve `abs` and prove it stays under the workspace or the `.mitii` sidecar.
 * Existing paths are realpath'd; new paths are rebuilt under a safe parent.
 */
export function assertInsideWorkspace(
  workspaceRoot: string,
  abs: string,
): string {
  const root = resolveWorkspaceRoot(workspaceRoot);
  const target = resolve(abs);

  try {
    const real = realpathSync(target);
    if (!isAllowedRealPath(root, real)) throw new Error('path_outside_workspace');
    return real;
  } catch (err) {
    if (err instanceof Error && err.message === 'path_outside_workspace') {
      throw err;
    }
  }

  // Path does not exist yet: walk up to an existing ancestor under the root,
  // then rebuild the path under that ancestor's real location (handles /var →
  // /private/var and other root symlinks).
  let parent = dirname(target);
  for (;;) {
    try {
      const parentReal = realpathSync(parent);
      if (!isAllowedRealPath(root, parentReal)) {
        throw new Error('path_outside_workspace');
      }
      const rest = relative(parent, target);
      if (!rest || rest.startsWith(`..${sep}`) || rest === '..') {
        throw new Error('path_outside_workspace');
      }
      const rebuilt = join(parentReal, rest);
      if (!isAllowedRealPath(root, rebuilt)) {
        throw new Error('path_outside_workspace');
      }
      return rebuilt;
    } catch (err) {
      if (err instanceof Error && err.message === 'path_outside_workspace') {
        throw err;
      }
      const next = dirname(parent);
      if (next === parent) break;
      parent = next;
    }
  }

  throw new Error('path_outside_workspace');
}
