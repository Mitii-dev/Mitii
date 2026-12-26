import * as path from "node:path";

import type { WorkspaceFileSystemPort } from "../contracts";
import { canonicalizeHostProjectStoreRelativePath } from "./HostProjectStorePath";
import {
  isPathWithinScopes,
  isPhysicalPathWithinRoot,
  PathContainmentError,
  resolveContainedPath,
  type ContainedPath,
} from "./PathContainment";

/**
 * Detect absolute / parent-escape requests before normalizeRelativePath throws.
 * Returns the resolved absolute candidate, or undefined for normal relative paths.
 */
export function tryResolveEscapeCandidate(
  requestedPath: string,
  absoluteWorkspaceRoot: string,
): string | undefined {
  assertNoNullBytes(requestedPath);
  const withoutAt = requestedPath.replace(/^@(?=[A-Za-z0-9_.-])/, "");
  const slashNormalized = withoutAt.replace(/\\/g, "/");
  if (isAbsolutePath(slashNormalized)) {
    return path.resolve(slashNormalized);
  }
  const normalized = path.posix.normalize(slashNormalized);
  if (normalized === ".." || normalized.startsWith("../")) {
    return path.resolve(absoluteWorkspaceRoot, normalized);
  }
  return undefined;
}

export async function resolveEscapeOrExternalPath(params: {
  fileSystem: WorkspaceFileSystemPort;
  requestedPath: string;
  absoluteCandidate: string;
  absoluteRoot: string;
  physicalRoot: string;
  pathScopes: readonly string[];
  extraAllowedRoots?: readonly string[];
  mustExist?: boolean;
}): Promise<ContainedPath> {
  if (isPhysicalPathWithinRoot(params.absoluteRoot, params.absoluteCandidate)) {
    const relative = path
      .relative(params.absoluteRoot, params.absoluteCandidate)
      .split(path.sep)
      .join("/");
    const relativePath = relative === "" ? "." : relative;
    if (!isPathWithinScopes(relativePath, params.pathScopes)) {
      throw new PathContainmentError(
        "path_out_of_scope",
        `Path "${relativePath}" is outside granted pathScopes.`,
      );
    }
    return resolveContainedPath({
      fileSystem: params.fileSystem,
      workspaceRoot: params.absoluteRoot,
      requestedPath: relativePath,
      pathScopes: params.pathScopes,
      extraAllowedRoots: params.extraAllowedRoots,
      mustExist: params.mustExist,
    });
  }

  const storeRelative = await canonicalizeHostProjectStoreRelativePath({
    fileSystem: params.fileSystem,
    workspaceRoot: params.absoluteRoot,
    candidatePath: params.absoluteCandidate,
  });
  if (storeRelative) {
    return resolveContainedPath({
      fileSystem: params.fileSystem,
      workspaceRoot: params.absoluteRoot,
      requestedPath: storeRelative,
      pathScopes: params.pathScopes,
      extraAllowedRoots: params.extraAllowedRoots,
      mustExist: params.mustExist,
    });
  }

  const allowedRoots = await resolveAllowedExternalRoots({
    fileSystem: params.fileSystem,
    roots: params.extraAllowedRoots ?? [],
  });

  let realPath: string | undefined;
  try {
    realPath = await params.fileSystem.realpath(params.absoluteCandidate);
  } catch {
    realPath = undefined;
  }

  const probe = realPath ?? params.absoluteCandidate;
  const admitted = allowedRoots.some(
    (root) =>
      isPhysicalPathWithinRoot(root, params.absoluteCandidate) ||
      isPhysicalPathWithinRoot(root, probe),
  );
  if (!admitted) {
    throw new PathContainmentError(
      "path_escape",
      `Path escapes the workspace: "${params.requestedPath}".`,
    );
  }

  if (realPath === undefined) {
    if (params.mustExist === false) {
      return {
        relativePath: params.absoluteCandidate,
        absolutePath: params.absoluteCandidate,
        realPath: params.absoluteCandidate,
      };
    }
    throw new PathContainmentError(
      "execution_failed",
      `Path does not exist or cannot be resolved: "${params.requestedPath}".`,
    );
  }

  if (!allowedRoots.some((root) => isPhysicalPathWithinRoot(root, realPath))) {
    throw new PathContainmentError(
      "symlink_escape",
      `Symlink target escapes approved root for "${params.requestedPath}".`,
    );
  }

  return {
    relativePath: params.absoluteCandidate,
    absolutePath: params.absoluteCandidate,
    realPath,
  };
}

async function resolveAllowedExternalRoots(params: {
  fileSystem: WorkspaceFileSystemPort;
  roots: readonly string[];
}): Promise<string[]> {
  const resolved: string[] = [];
  for (const root of params.roots) {
    const absolute = path.resolve(root);
    resolved.push(absolute);
    try {
      const physical = await params.fileSystem.realpath(absolute);
      if (physical !== absolute) {
        resolved.push(physical);
      }
    } catch {
      // Keep logical root only.
    }
  }
  return [...new Set(resolved)];
}

function assertNoNullBytes(targetPath: string): void {
  if (targetPath.includes("\0")) {
    throw new PathContainmentError(
      "path_escape",
      `Path contains null bytes: "${targetPath}".`,
    );
  }
}

function isAbsolutePath(slashNormalizedPath: string): boolean {
  return (
    path.posix.isAbsolute(slashNormalizedPath) ||
    /^[a-zA-Z]:\//.test(slashNormalizedPath)
  );
}
