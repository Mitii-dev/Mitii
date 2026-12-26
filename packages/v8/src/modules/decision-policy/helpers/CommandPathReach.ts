import * as path from "node:path";

import { HARMLESS_ABSOLUTE_PATHS } from "../rules/commandRisk";

const HOME_PREFIX = /^(?:~|\$HOME|\$\{HOME\}|~[A-Za-z0-9_.-]+)(?:\/|$)/;
const WINDOWS_ABSOLUTE = /^[A-Za-z]:[\\/]/;
const NOT_A_PATH = /[\s'"`;|&<>()!]/;

/** The path a command argument names, or undefined when it is not path-like. */
function pathOperand(token: string): string | undefined {
  let value = token;
  const equals = value.indexOf("=");
  if (value.startsWith("-")) {
    if (equals < 0) return undefined;
    value = value.slice(equals + 1);
  } else if (equals > 0 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(value.slice(0, equals))) {
    value = value.slice(equals + 1);
  }
  if (!value || NOT_A_PATH.test(value) || value.includes("://")) {
    return undefined;
  }
  return value.replace(/\\/g, "/");
}

function normalizeRoot(root: string): string {
  return path.posix.normalize(root.replace(/\\/g, "/")).replace(/\/+$/, "") || "/";
}

function isInside(root: string, target: string): boolean {
  const relative = path.posix.relative(root, target);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !path.posix.isAbsolute(relative))
  );
}

/**
 * Whether a command argument points outside the workspace: the user's home,
 * an absolute path elsewhere, or a relative path that climbs out. Without a
 * known workspace root every absolute or climbing path counts as outside.
 */
export function argumentLeavesWorkspace(
  token: string,
  workspaceRoot: string | undefined,
): boolean {
  const value = pathOperand(token);
  if (!value) return false;
  if (HOME_PREFIX.test(value)) return true;
  if (HARMLESS_ABSOLUTE_PATHS.has(value)) return false;
  const root = workspaceRoot ? normalizeRoot(workspaceRoot) : undefined;
  if (value.startsWith("/") || WINDOWS_ABSOLUTE.test(value)) {
    if (!root) return true;
    return !isInside(root, path.posix.normalize(value));
  }
  const climbs =
    value === ".." ||
    value.startsWith("../") ||
    value.includes("/../") ||
    value.endsWith("/..");
  if (!climbs) return false;
  if (!root) return true;
  return !isInside(root, path.posix.resolve(root, value));
}

/** Resolve a path operand against the workspace when it is path-like. */
export function resolveCommandPathOperand(
  token: string,
  workspaceRoot: string | undefined,
): string | undefined {
  const value = pathOperand(token);
  if (!value) return undefined;
  if (value.startsWith("/") || WINDOWS_ABSOLUTE.test(value)) {
    return path.posix.normalize(value);
  }
  if (!workspaceRoot) return value;
  return path.posix.normalize(
    path.posix.resolve(normalizeRoot(workspaceRoot), value),
  );
}
