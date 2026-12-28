import * as path from "node:path";

import type { ToolReasonCode } from "../contracts";

export class PathContainmentError extends Error {
  public readonly reasonCode: ToolReasonCode;

  constructor(reasonCode: ToolReasonCode, message: string) {
    super(message);
    this.name = "PathContainmentError";
    this.reasonCode = reasonCode;
  }
}

export interface ContainedPath {
  relativePath: string;
  absolutePath: string;
  realPath: string;
}

export function assertNoNullBytes(targetPath: string): void {
  if (targetPath.includes("\0")) {
    throw new PathContainmentError(
      "path_escape",
      `Path contains null bytes: "${targetPath}".`,
    );
  }
}

export function isAbsolutePath(slashNormalizedPath: string): boolean {
  return (
    path.posix.isAbsolute(slashNormalizedPath) ||
    /^[a-zA-Z]:\//.test(slashNormalizedPath)
  );
}

/**
 * Normalizes a repository-relative path for grant/scope checks.
 */
export function normalizeRelativePath(targetPath: string): string {
  assertNoNullBytes(targetPath);

  // Chat @-mentions (@packages, @apps/docs) should resolve as workspace paths.
  const withoutAtMention = targetPath.replace(/^@(?=[A-Za-z0-9_.-])/, "");
  const slashNormalized = withoutAtMention.replace(/\\/g, "/");
  if (isAbsolutePath(slashNormalized)) {
    throw new PathContainmentError(
      "path_escape",
      `Expected a relative path, received absolute: "${targetPath}".`,
    );
  }

  const normalized = path.posix.normalize(slashNormalized);
  const trimmed = normalized.replace(/^\/+/, "").replace(/\/+$/, "");

  if (trimmed === ".." || trimmed.startsWith("../")) {
    throw new PathContainmentError(
      "path_escape",
      `Path escapes the workspace: "${targetPath}".`,
    );
  }

  if (trimmed === "." || trimmed === "") {
    return ".";
  }

  return trimmed;
}

export function isPathWithinScopes(
  relativePath: string,
  pathScopes: readonly string[],
): boolean {
  const normalizedTarget = normalizeRelativePath(relativePath);
  for (const scope of pathScopes) {
    const normalizedScope = normalizeRelativePath(scope);
    if (normalizedScope === ".") {
      return true;
    }
    if (
      normalizedTarget === normalizedScope ||
      normalizedTarget.startsWith(`${normalizedScope}/`)
    ) {
      return true;
    }
  }
  return false;
}

export function isPhysicalPathWithinRoot(
  workspaceRoot: string,
  absolutePath: string,
): boolean {
  if (workspaceRoot.includes("\0") || absolutePath.includes("\0")) {
    return false;
  }
  const absoluteRoot = path.resolve(workspaceRoot);
  const absoluteTarget = path.resolve(absolutePath);
  const relative = path.relative(absoluteRoot, absoluteTarget);
  return (
    relative === "" ||
    (relative !== ".." &&
      !relative.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relative))
  );
}
