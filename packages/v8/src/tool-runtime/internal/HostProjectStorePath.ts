import { realpathSync } from "node:fs";
import * as path from "node:path";

import type { WorkspaceFileSystemPort } from "../contracts";
import { isPhysicalPathWithinRoot } from "./PathContainment";

/**
 * Workspace `.mitii` may be a host project-store symlink outside the repo.
 * Paths under that store stay readable when they resolve inside the real `.mitii`.
 */
export async function isHostProjectStorePath(input: {
  fileSystem: WorkspaceFileSystemPort;
  absoluteRoot: string;
  relativePath: string;
  realPath: string;
}): Promise<boolean> {
  if (
    input.relativePath !== ".mitii" &&
    !input.relativePath.startsWith(".mitii/")
  ) {
    return false;
  }
  try {
    const realStore = await input.fileSystem.realpath(
      path.join(input.absoluteRoot, ".mitii"),
    );
    return isPhysicalPathWithinRoot(realStore, input.realPath);
  } catch {
    return false;
  }
}

/** Real path of the workspace `.mitii` store, when it exists. */
export function resolveHostProjectStoreRootSync(
  workspaceRoot: string | undefined,
): string | undefined {
  if (!workspaceRoot?.trim()) return undefined;
  try {
    return realpathSync(path.join(workspaceRoot, ".mitii"));
  } catch {
    return undefined;
  }
}

/**
 * Map a real path under the `.mitii` store back to `.mitii/...`.
 * Search hits and climbing paths otherwise leak the host sidecar location.
 */
export async function canonicalizeHostProjectStoreRelativePath(input: {
  fileSystem: WorkspaceFileSystemPort;
  workspaceRoot: string;
  candidatePath: string;
}): Promise<string | undefined> {
  const absoluteRoot = path.resolve(input.workspaceRoot);
  let realStore: string;
  try {
    realStore = await input.fileSystem.realpath(path.join(absoluteRoot, ".mitii"));
  } catch {
    return undefined;
  }
  const candidate = input.candidatePath.replace(/\\/g, "/");
  const absoluteCandidate = path.isAbsolute(candidate)
    ? path.resolve(candidate)
    : path.resolve(absoluteRoot, candidate);
  let realPath: string;
  try {
    realPath = await input.fileSystem.realpath(absoluteCandidate);
  } catch {
    realPath = absoluteCandidate;
  }
  if (!isPhysicalPathWithinRoot(realStore, realPath)) return undefined;
  const inside = path.relative(realStore, realPath).split(path.sep).join("/");
  return inside === "" ? ".mitii" : `.mitii/${inside}`;
}

/** True when a resolved command path lands inside the `.mitii` store. */
export function pathResolvesInsideHostProjectStore(input: {
  tokenPath: string;
  workspaceRoot: string;
  storeRealRoot: string;
}): boolean {
  const value = input.tokenPath.replace(/\\/g, "/");
  const absolute = value.startsWith("/") || /^[A-Za-z]:\//.test(value)
    ? path.resolve(value)
    : path.resolve(input.workspaceRoot, value);
  try {
    const real = realpathSync(absolute);
    return isPhysicalPathWithinRoot(input.storeRealRoot, real);
  } catch {
    return isPhysicalPathWithinRoot(input.storeRealRoot, absolute);
  }
}
